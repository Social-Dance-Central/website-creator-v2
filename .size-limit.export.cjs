const fs = require("node:fs");

// Budgets for the EXPORTED customer site (what a visitor of a published site downloads),
// measured by `npm run size:export` on the output of scripts/size-export.ts. The editor
// bundle is budgeted separately in .size-limit.cjs. How to raise a cap and the dated
// history: docs/size-budget-history.md. Keep real headroom; no dated comments here.

/**
 * First-load JS of one generated site: the entry script plus every chunk its index.html
 * preloads. Falls back to a glob so size-limit still errors on the real problem
 * (the fixture was not built) instead of on this helper.
 */
function startupChunks(site) {
  const dist = `.size-export/${site}/dist`;
  try {
    const html = fs.readFileSync(`${dist}/index.html`, "utf8");
    const files = new Set();
    for (const m of html.matchAll(/<script[^>]*type="module"[^>]*\ssrc="([^"]+)"/g)) files.add(m[1]);
    for (const m of html.matchAll(/<link[^>]*rel="modulepreload"[^>]*\shref="([^"]+)"/g)) files.add(m[1]);
    const paths = [...files].filter((f) => f.endsWith(".js")).map((f) => `${dist}${f}`);
    if (paths.length > 0) return paths;
  } catch {
    // fall through
  }
  return [`${dist}/assets/index-*.js`];
}

const LIMITS = {
  // 2026-11-28: plain total 405 → 406 KB — the poll section's free-text box (+0.12 KB gzipped,
  // shared PollSection chunk) on a clean export build.
  plain: { startup: "255 KB", total: "406 KB" },
  app: { startup: "263 KB", total: "560 KB" },
};

module.exports = Object.entries(LIMITS).flatMap(([site, limit]) => [
  { name: `Export ${site}: startup JS (entry + static imports)`, path: startupChunks(site), gzip: true, limit: limit.startup },
  { name: `Export ${site}: total JS (all chunks)`, path: `.size-export/${site}/dist/assets/*.js`, gzip: true, limit: limit.total },
]);
