// @vitest-environment node
/** DEAD-HYG-9: the one base64url codec (editor, published app, server). */
import { describe, expect, it } from "vitest";
import { base64UrlToBytes, bytesToBase64Url } from "../base64url.js";

describe("base64url codec", () => {
  it("round-trips every byte value, unpadded, in the url alphabet", () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    const text = bytesToBase64Url(bytes);
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(text).toBe(Buffer.from(bytes).toString("base64url"));
    expect(Array.from(base64UrlToBytes(text) ?? [])).toEqual(Array.from(bytes));
  });

  it.each([1, 2, 3, 65])("decodes a %i-byte value whatever its padding length", (length) => {
    const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + 4) % 256);
    expect(Array.from(base64UrlToBytes(Buffer.from(bytes).toString("base64url")) ?? [])).toEqual(Array.from(bytes));
  });

  it.each(["", "abc=", "a+b/", "a b", "a\nb", "é"])("refuses %j", (value) => {
    expect(base64UrlToBytes(value)).toBeNull();
  });

  it("encodes an empty array as an empty string", () => {
    expect(bytesToBase64Url(new Uint8Array())).toBe("");
  });
});
