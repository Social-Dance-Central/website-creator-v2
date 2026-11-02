const fs = require("node:fs");

const collaborationBuild = process.env.SIZE_LIMIT_COLLAB === "true";

// Budgets, how to raise them and the dated ratchet history: docs/size-budget-history.md.
// Keep real headroom (see that doc); do not add dated comments here.

/**
 * The JS a visitor must download before the editor starts: the entry script plus every
 * chunk dist/index.html preloads (Vite lists the entry's static import graph there).
 * Falls back to the entry chunk glob when dist/ is missing so `size-limit` still errors
 * on the real problem (no build) instead of on this helper.
 */
function startupChunks() {
  try {
    const html = fs.readFileSync("dist/index.html", "utf8");
    const files = new Set();
    for (const m of html.matchAll(/<script[^>]*type="module"[^>]*\ssrc="([^"]+)"/g)) files.add(m[1]);
    for (const m of html.matchAll(/<link[^>]*rel="modulepreload"[^>]*\shref="([^"]+)"/g)) files.add(m[1]);
    const paths = [...files].filter((f) => f.endsWith(".js")).map((f) => `dist${f}`);
    if (paths.length > 0) return paths;
  } catch {
    // fall through
  }
  return ["dist/assets/index-*.js"];
}

module.exports = [
  {
    // Real startup cost: entry chunk + its static imports. A lazy panel or section chunk
    // does not count here, so growth in this number is a startup regression.
    name: "Startup JS (entry + static imports)",
    path: startupChunks(),
    gzip: true,
    limit: collaborationBuild ? "769 KB" : "732 KB",
  },
  {
    // Every chunk, gzipped and summed. Also grows when the bundler splits shared code
    // into more chunks, so it guards against unbounded growth rather than startup cost.
    name: "Total JS (all chunks)",
    path: "dist/assets/*.js",
    gzip: true,
    limit: collaborationBuild ? "930 KB" : "893 KB",
  },
  {
    name: "Total CSS",
    path: "dist/assets/*.css",
    gzip: true,
    limit: "50 KB",
  },
];
