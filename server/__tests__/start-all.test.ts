// @vitest-environment node
import { execFile } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { gunzipSync } from "node:zlib";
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

// Fake Sentry ingest: collects every envelope the SDK posts, keyed by the DSN
// project id (one per check) so parallel/sequential checks never mix.
let ingest: Server;
let ingestPort = 0;
const envelopes = new Map<string, string[]>();
beforeAll(async () => {
  ingest = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const raw = Buffer.concat(chunks);
      const body = req.headers["content-encoding"] === "gzip" ? gunzipSync(raw).toString("utf8") : raw.toString("utf8");
      const project = /\/api\/([^/]+)\//.exec(req.url ?? "")?.[1] ?? "unknown";
      envelopes.set(project, [...(envelopes.get(project) ?? []), body]);
      res.writeHead(200, { "content-type": "application/json" }).end("{}");
    });
  });
  await new Promise<void>((resolve) => ingest.listen(0, "127.0.0.1", resolve));
  ingestPort = (ingest.address() as AddressInfo).port;
});
afterAll(() => { ingest.close(); });

const SECRET = "probe-origin-secret-value";

// A real ESM process is essential: Vitest's transformed imports hide the loader
// ordering bug. The fixture loads Express statically, just like the app, throws
// from a route that received the Cloudflare origin-secret header, and flushes.
// What it proves for the real start commands: the preload initialised Sentry
// before the app graph, Express errors reach Sentry through
// setupExpressErrorHandler with the right component tag, and the origin secret
// never leaves the process (errors or spans — tracing is enabled here on purpose).
const fixture = `
  import express from 'express';
  import * as Sentry from '@sentry/node';
  const app = express();
  app.get('/boom', () => { throw new Error('preload-probe-error'); });
  Sentry.setupExpressErrorHandler(app);
  app.use((_err, _req, res, _next) => { res.status(500).end(); });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  await fetch('http://127.0.0.1:' + server.address().port + '/boom', {
    headers: { 'x-sdc-origin-verify': '${SECRET}' },
  });
  await Sentry.flush(2000);
  server.close();
  process.stdout.write(JSON.stringify({
    component: Sentry.getCurrentScope().getScopeData().tags.component,
  }));
  await Sentry.close(100);
`;

let probeId = 0;
async function checkPreload(args: string[], cwd: string, component: string) {
  const project = String(++probeId);
  const { stdout, stderr } = await exec(process.execPath, [
    ...args, "--input-type=module", "--eval", fixture,
  ], {
    cwd,
    timeout: 10_000,
    env: {
      ...process.env,
      NODE_OPTIONS: "",
      SENTRY_DSN: `http://public@127.0.0.1:${String(ingestPort)}/${project}`,
      SENTRY_TRACES_SAMPLE_RATE: "1",
    },
  });
  expect(stderr).not.toContain("not instrumented");
  expect(JSON.parse(stdout)).toEqual({ component });
  const received = (envelopes.get(project) ?? []).join("\n");
  // The Express route error was captured and tagged with this service.
  expect(received).toContain("preload-probe-error");
  expect(received).toContain(`"component":"${component}"`);
  // The origin credential is never sent — not in errors, not in spans.
  expect(received).not.toContain(SECRET);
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
