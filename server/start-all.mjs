// Runs the web server and the export worker in a single container.
//
// This is the single-container fallback for platforms where provisioning a
// separate worker service isn't convenient. The recommended production setup
// is two services from the same image (`npm run start:web` and
// `npm run start:worker`), which scale independently — see nixpacks.toml.
//
// The web server is the critical process: if it exits, tear everything down and
// exit non-zero so the platform restarts the container. A worker exit, however,
// must NOT take the site down — a misconfigured worker (e.g. missing GITHUB_APP_*
// / DATABASE_URL) should leave web serving; fix the env and redeploy to recover.
import { spawn } from "node:child_process";

const ENTRIES = [
  ["web", "server-dist/web/index.js"],
  ["worker", "server-dist/worker/index.js"],
];

let shuttingDown = false;
const children = [];

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    try {
      child.kill("SIGTERM");
    } catch {
      // already gone
    }
  }
  setTimeout(() => process.exit(code), 5000);
}

for (const [name, entry] of ENTRIES) {
  // Each child must install Sentry's ESM hooks before loading its entrypoint.
  const child = spawn("node", ["--import", `./server-dist/${name}/instrument.js`, entry], { stdio: "inherit", env: process.env });
  child.on("exit", (code, signal) => {
    const detail = `code=${code ?? "null"}, signal=${signal ?? "null"}`;
    if (name === "web") {
      console.error(`[start-all] web exited (${detail}); shutting down container`);
      shutdown(code ?? 1);
    } else {
      // Worker died — keep web up. Recover by fixing env vars and redeploying.
      console.error(`[start-all] worker exited (${detail}); web continues serving. Fix worker env + redeploy to restore job processing.`);
    }
  });
  children.push(child);
}

for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, () => { shutdown(0); });
}
