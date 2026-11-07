import { describe, expect, it } from "vitest";
import { parsePassScan, passQrText } from "../pass-qr";

describe("pass QR", () => {
  it("encodes the desk code in upper case behind PASS:", () => {
    expect(passQrText("k7qx3m9")).toBe("PASS:K7QX3M9");
  });

  it("reads a scanned or typed pass back, forgiving case, spaces, hyphens and look-alikes", () => {
    expect(parsePassScan("PASS:K7QX3M9")).toBe("K7QX3M9");
    expect(parsePassScan(" pass:k7q-x3m9 ")).toBe("K7QX3M9");
    expect(parsePassScan("PASS:B3AFOWX")).toBe("B3AF0WX");
    expect(parsePassScan("PASS:I1L0O00")).toBe("1110000");
  });

  it("is null for a wristband code, a link, a short or non-Crockford code", () => {
    expect(parsePassScan("7K3M9QX2")).toBeNull();
    expect(parsePassScan("https://fest.test/7K3M9QX2")).toBeNull();
    expect(parsePassScan("PASS:K7QX3M")).toBeNull();
    expect(parsePassScan("PASS:K7QX3MU")).toBeNull();
    expect(parsePassScan("PASS:K7QX3M92")).toBeNull();
  });
});
