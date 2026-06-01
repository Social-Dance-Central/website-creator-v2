// Runs the web server and the export worker in a single container.
//
// This is the single-container fallback for platforms where provisioning a
// separate worker service isn't convenient. The recommended production setup
// is two services from the same image (`npm run start:web` and
// `npm run start:worker`), which scale independently — see nixpacks.toml.
//
// If either process exits, we tear down the other and exit non-zero so the
// platform restarts the container instead of silently losing the worker.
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
  const child = spawn("node", [entry], { stdio: "inherit", env: process.env });
  child.on("exit", (code, signal) => {
    console.error(`[start-all] ${name} exited (code=${code ?? "null"}, signal=${signal ?? "null"}); shutting down`);
    shutdown(code ?? 1);
  });
  children.push(child);
}

for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, () => { shutdown(0); });
}
