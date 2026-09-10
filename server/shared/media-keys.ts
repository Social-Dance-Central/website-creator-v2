/* eslint-disable no-control-regex -- Reject control bytes in storage identities. */
/** Require a canonical key under the complete authorized page prefix. */
export function isPageMediaKey(key: string, pageId: string): boolean {
  return key.startsWith(`pages/${pageId}/`) && key.split("/").every((part) =>
    part.length > 0 && part !== "." && part !== ".." && !/[\\%?#\u0000-\u001f]/.test(part));
}
