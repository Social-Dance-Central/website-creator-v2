const fs = require("node:fs");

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
    limit: "810 KB",
  },
  {
    // Every chunk, gzipped and summed. Also grows when the bundler splits shared code
    // into more chunks, so it guards against unbounded growth rather than startup cost.
    name: "Total JS (all chunks)",
    path: "dist/assets/*.js",
    gzip: true,
    // 2026-11-28: 1065 → 1067 KB. The points-pool quiz (team-bonus editor rows, publish-time
    // weight sync) added ~0.75 KB gzipped on a clean dist build.
    // 2026-11-28: 1067 → 1071 KB. Quiz explanations + free-text questions (editor fields,
    // Stats list, answer API) added ~2.6 KB gzipped on a clean dist build.
    // 2026-11-29: 1071 → 1073 KB. Vote questions (editor team field, vote mode in the app)
    // on top of main's scoreboard changes: ~1.2 KB gzipped on a clean dist build.
    // 2026-12-03: 1120 → 1128 KB. Ticket store promo codes (editor block, client, 8-language
    // visitor strings) on top of the email work: clean local 1115.6 KB; see size-budget-history.md.
    // 2026-12-04: 1128 → 1132 KB. Themed dropdowns everywhere (#882): ThemedSelect replaces the
    // native <select>s in the staff app, ticket/store/form sections (all rendered by the editor
    // preview, so they land in the editor's chunk graph). CI measured 1128.90 KB.
    // 2026-12-05: 1132 → 1140 KB. Festival schema 42 (#859): migration 0042 in the setup.sql
    // chunk, survey answer limits and the visible-only Stats polling. Clean local 1135.3 KB.
    limit: "1210 KB",
  },
  {
    name: "Total CSS",
    path: "dist/assets/*.css",
    gzip: true,
    limit: "50 KB",
  },
];
