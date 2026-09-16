const collaborationBuild = process.env.SIZE_LIMIT_COLLAB === "true";

module.exports = [
  {
    path: "dist/assets/*.js",
    gzip: true,
    // Keep the default-off regression gate at its original budget. The enabled
    // build explicitly accounts for the Yjs/Hocuspocus runtime instead of
    // silently weakening the default bundle's gate.
    limit: collaborationBuild ? "785 KB" : "750 KB",
  },
  {
    path: "dist/assets/*.css",
    gzip: true,
    limit: "50 KB",
  },
];
