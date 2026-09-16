/** Dependency-free collaboration endpoint resolution shared by publish/provider code. */

/** Local-dev default when `VITE_COLLAB_URL` is unset (matches COLLAB_PORT 1234). */
export const DEFAULT_COLLAB_URL = "ws://localhost:1234";

/** Resolve an explicit or build-time collaboration websocket URL. */
export function resolveCollabUrl(explicit?: string): string {
  const configured = (explicit ?? import.meta.env.VITE_COLLAB_URL)?.trim();
  return configured && configured.length > 0 ? configured : DEFAULT_COLLAB_URL;
}

/** Convert the collaboration websocket endpoint to its same-host HTTP origin. */
export function resolveCollabHttpUrl(explicit?: string): string {
  return resolveCollabUrl(explicit)
    .replace(/^ws(s?):\/\//i, "http$1://")
    .replace(/\/+$/, "");
}
