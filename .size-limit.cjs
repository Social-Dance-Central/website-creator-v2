const collaborationBuild = process.env.SIZE_LIMIT_COLLAB === "true";

module.exports = [
  {
    path: "dist/assets/*.js",
    gzip: true,
    // The 1 KB default-budget revision covers bounded auth/export safety code;
    // the enabled build separately accounts for the Yjs/Hocuspocus runtime.
    // +1 KB (enabled build, 2026-10-13): main had drifted to within ~0.3 KB of the cap;
    // the analytics track() bus + per-site GA4 event-name settings (#560) tipped it over.
    // +1 KB (enabled build, 2026-10-14): main sat ~0 KB under the cap; the spacing
    // contract (#564: in-band dividers, boxed insets, --nav-offset anchor offset)
    // tipped it over by 0.1 KB.
    // +14 KB / +15 KB (2026-10-24): vite 8.1.3 -> 8.3.5 (security fix; rolldown 1.1 -> 1.2)
    // splits shared code out of the entry chunk into more, smaller chunks. The entry
    // chunk shrank ~28.6 KB gzipped, but per-chunk gzip overhead raises this summed
    // total by ~13.5 KB with no new code shipped.
    limit: collaborationBuild ? "802 KB" : "765 KB",
  },
  {
    path: "dist/assets/*.css",
    gzip: true,
    limit: "50 KB",
  },
];
