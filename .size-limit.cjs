const collaborationBuild = process.env.SIZE_LIMIT_COLLAB === "true";

module.exports = [
  {
    path: "dist/assets/*.js",
    gzip: true,
    // The 1 KB default-budget revision covers bounded auth/export safety code;
    // the enabled build separately accounts for the Yjs/Hocuspocus runtime.
    limit: collaborationBuild ? "785 KB" : "751 KB",
  },
  {
    path: "dist/assets/*.css",
    gzip: true,
    limit: "50 KB",
  },
];
