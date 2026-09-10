/**
 * @file server/worker/services/export-file.ts
 * @description The one shared shape for a generated export file. It lives in its
 * own leaf module (no imports) so both the producers (github-push, R2 sink) and
 * the local-fs sink can depend on it without forming an import cycle.
 */

export interface ExportFile {
  path: string;
  content: string;
  encoding: "utf-8" | "base64";
}
