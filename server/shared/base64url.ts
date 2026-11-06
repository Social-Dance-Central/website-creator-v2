/**
 * The one base64url codec (RFC 4648 §5, unpadded) for the editor, the published app and the
 * server: VAPID keys, push-subscription keys, JWT payload segments. Browser + Node (atob/btoa
 * are global in both); DOM-free, so it compiles in both `server/shared` builds and ships in
 * exports (EXPORT_MANIFEST.sharedRegistryFiles).
 *
 * The service worker template keeps its own hand mirror (`keyBytes()` in pwa-assets.ts: sw.js
 * cannot import modules), pinned by sw-messages.parity.test.ts.
 */

const BASE64URL = /^[A-Za-z0-9_-]+$/;

/** Decode unpadded base64url to bytes; null for anything outside the alphabet (padding included). */
export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> | null {
  if (!BASE64URL.test(value)) return null;
  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** Encode bytes as unpadded base64url. */
export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
