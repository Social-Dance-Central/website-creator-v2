/**
 * @file vapid-keys.ts
 * @description Generate a VAPID (Web Push) key pair IN THE BROWSER for Admin →
 * App backend → Push keys. The editor never stores or sends the private key: the
 * admin copies it once into the published app's Railway variables
 * (`VAPID_PRIVATE_KEY`) and only the public key is saved on the page
 * (`app_push_public_key`).
 *
 * Encoding is exactly what the `web-push` library and `PushManager.subscribe`
 * expect: public key = the raw uncompressed P-256 point (65 bytes, leading 0x04),
 * private key = the 32-byte scalar (JWK `d`), both base64url without padding.
 */

export interface VapidKeyPair {
  publicKey: string;
  privateKey: string;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** A fresh P-256 VAPID key pair from WebCrypto (`subtle` defaults to the global one). */
export async function generateVapidKeyPair(subtle: SubtleCrypto = globalThis.crypto.subtle): Promise<VapidKeyPair> {
  const pair = await subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const raw = new Uint8Array(await subtle.exportKey("raw", pair.publicKey));
  const jwk = await subtle.exportKey("jwk", pair.privateKey);
  if (raw.length !== 65 || raw[0] !== 0x04 || typeof jwk.d !== "string") {
    throw new Error("Unexpected VAPID key encoding");
  }
  // JWK `d` is already base64url (unpadded) per RFC 7518; normalise defensively.
  return { publicKey: bytesToBase64Url(raw), privateKey: jwk.d.replace(/=+$/, "") };
}
