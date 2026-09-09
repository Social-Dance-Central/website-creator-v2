// @vitest-environment node
import { execFile } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import ts from "typescript";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const exec = promisify(execFile);
const root = resolve(import.meta.dirname, "../..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
  scripts: Record<string, string>;
};
let compiledRoot: string;

beforeAll(() => {
  // Compile the actual preload modules without depending on a prior app build.
  // Staying under the repo lets Node resolve the installed SDK from node_modules.
  compiledRoot = mkdtempSync(join(root, ".sentry-startup-"));
  for (const file of ["shared/sentry", "web/instrument", "worker/instrument"]) {
    const out = join(compiledRoot, "server-dist", `${file}.js`);
    mkdirSync(resolve(out, ".."), { recursive: true });
    const source = readFileSync(join(root, "server", `${file}.ts`), "utf8");
    writeFileSync(out, ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    }).outputText);
  }
  writeFileSync(join(compiledRoot, "package.json"), '{"type":"module"}');
});

afterAll(() => { if (compiledRoot) rmSync(compiledRoot, { recursive: true, force: true }); });

// A real ESM process is essential: Vitest's transformed imports hide the loader
// ordering bug. The fixture loads Express statically, just like the app.
const fixture = `
  import express from 'express';
  import * as Sentry from '@sentry/node';
  const app = express();
  Sentry.setupExpressErrorHandler(app);
  process.stdout.write(JSON.stringify({
    wrapped: !!app.use.__wrapped,
    component: Sentry.getCurrentScope().getScopeData().tags.component,
  }));
  await Sentry.close(100);
`;

async function checkPreload(args: string[], cwd: string, component: string) {
  const { stdout, stderr } = await exec(process.execPath, [
    ...args, "--input-type=module", "--eval", fixture,
  ], {
    cwd,
    timeout: 10_000,
    env: {
      ...process.env,
      NODE_OPTIONS: "",
      SENTRY_DSN: "http://public@127.0.0.1:1/1",
      SENTRY_TRACES_SAMPLE_RATE: "1",
    },
  });
  expect(stderr).not.toContain("not instrumented");
  expect(JSON.parse(stdout)).toEqual({ wrapped: true, component });
}

describe("Sentry startup preloads", () => {
  it.each([
    ["start:web", "web"], ["start:worker", "worker"],
    ["dev", "web"], ["dev:worker", "worker"],
  ])("instruments static ESM imports with the %s command", async (script, component) => {
    const command = pkg.scripts[script];
    if (!command) throw new Error(`Missing script: ${script}`);
    const args = command.split(" ");
    // Keep the configured Node flags; replace only the application entry with
    // the fixture so tests never bind a production port or connect to a database.
    const flags = args.slice(args.indexOf("node") + 1, -1);
    await checkPreload(flags, script.startsWith("start:") ? compiledRoot : root, component);
  }, 15_000);

  it("instruments both child commands launched by start-all", async () => {
    const { stdout } = await exec(process.execPath, ["--input-type=module", "--eval", `
      import childProcess from 'node:child_process';
      import { syncBuiltinESMExports } from 'node:module';
      import { EventEmitter } from 'node:events';
      const commands = [];
      childProcess.spawn = (command, args) => {
        commands.push({ command, args });
        return new EventEmitter();
      };
      syncBuiltinESMExports();
      await import('./server/start-all.mjs');
      process.stdout.write(JSON.stringify(commands));
    `], { cwd: root, timeout: 10_000, env: { ...process.env, NODE_OPTIONS: "" } });
    const commands = JSON.parse(stdout) as { command: string; args: string[] }[];
    expect(commands).toHaveLength(2);
    for (const [index, component] of ["web", "worker"].entries()) {
      const command = commands[index];
      if (!command) throw new Error(`Missing child command: ${component}`);
      expect(command.command).toBe("node");
      expect(command.args.at(-1)).toBe(`server-dist/${component}/index.js`);
      await checkPreload(command.args.slice(0, -1), compiledRoot, component);
    }
  }, 15_000);
});
