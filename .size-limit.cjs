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
    limit: collaborationBuild ? "787 KB" : "751 KB",
  },
  {
    path: "dist/assets/*.css",
    gzip: true,
    limit: "50 KB",
  },
];
