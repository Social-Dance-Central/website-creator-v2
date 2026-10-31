// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createECDH, createSign, createVerify, createPrivateKey, createPublicKey } from "node:crypto";
import { generateVapidKeyPair } from "../vapid-keys";
import { isVapidPublicKey } from "@shared/app-backend";

const B64URL = /^[A-Za-z0-9_-]+$/;

describe("generateVapidKeyPair", () => {
  it("encodes the public key as a 65-byte uncompressed P-256 point and the private key as 32 bytes, base64url", async () => {
    const { publicKey, privateKey } = await generateVapidKeyPair();
    expect(publicKey).toMatch(B64URL);
    expect(privateKey).toMatch(B64URL);
    const pub = Buffer.from(publicKey, "base64url");
    expect(pub.length).toBe(65);
    expect(pub[0]).toBe(0x04);
    expect(Buffer.from(privateKey, "base64url").length).toBe(32);
    expect(publicKey).toHaveLength(87);
    expect(privateKey).toHaveLength(43);
    expect(isVapidPublicKey(publicKey)).toBe(true);
  });

  it("produces a matching pair (the private scalar derives the public point, as web-push checks)", async () => {
    const { publicKey, privateKey } = await generateVapidKeyPair();
    const ecdh = createECDH("prime256v1");
    ecdh.setPrivateKey(Buffer.from(privateKey, "base64url"));
    expect(ecdh.getPublicKey().toString("base64url")).toBe(publicKey);
  });

  it("signs ES256 JWTs verifiable with the published public key", async () => {
    const { publicKey, privateKey } = await generateVapidKeyPair();
    const pub = Buffer.from(publicKey, "base64url");
    const jwk = { kty: "EC", crv: "P-256", x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33).toString("base64url") };
    const signer = createSign("SHA256");
    signer.update("payload");
    const signature = signer.sign(createPrivateKey({ key: { ...jwk, d: privateKey }, format: "jwk" }));
    const verifier = createVerify("SHA256");
    verifier.update("payload");
    expect(verifier.verify(createPublicKey({ key: jwk, format: "jwk" }), signature)).toBe(true);
  });

  it("is random per call", async () => {
    const [a, b] = await Promise.all([generateVapidKeyPair(), generateVapidKeyPair()]);
    expect(a.publicKey).not.toBe(b.publicKey);
    expect(a.privateKey).not.toBe(b.privateKey);
  });
});
