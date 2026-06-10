// @vitest-environment node
import { describe, it, expect } from "vitest";
import { assertPublicHttpUrl, blockedAddressReason } from "../assert-public-url.js";

describe("blockedAddressReason", () => {
  it("flags private/loopback/link-local IPv4", () => {
    expect(blockedAddressReason("10.0.0.5")).toMatch(/private/);
    expect(blockedAddressReason("127.0.0.1")).toMatch(/loopback/);
    expect(blockedAddressReason("169.254.169.254")).toMatch(/link-local/); // cloud metadata
    expect(blockedAddressReason("172.16.3.4")).toMatch(/private/);
    expect(blockedAddressReason("192.168.1.1")).toMatch(/private/);
    expect(blockedAddressReason("100.64.0.1")).toMatch(/CGNAT/);
  });
  it("flags loopback/ULA/link-local IPv6 (incl. v4-mapped)", () => {
    expect(blockedAddressReason("::1")).toMatch(/loopback/);
    expect(blockedAddressReason("fd00::1")).toMatch(/unique-local/);
    expect(blockedAddressReason("fe80::1")).toMatch(/link-local/);
    expect(blockedAddressReason("::ffff:127.0.0.1")).toMatch(/loopback/);
  });
  it("allows public addresses", () => {
    expect(blockedAddressReason("8.8.8.8")).toBeNull();
    expect(blockedAddressReason("1.1.1.1")).toBeNull();
    expect(blockedAddressReason("2606:4700:4700::1111")).toBeNull();
  });
});

describe("assertPublicHttpUrl", () => {
  it("rejects non-http(s) schemes", async () => {
    await expect(assertPublicHttpUrl("file:///etc/passwd")).rejects.toThrow(/not http/);
    await expect(assertPublicHttpUrl("ftp://example.com/x")).rejects.toThrow(/not http/);
  });
  it("rejects invalid URLs", async () => {
    await expect(assertPublicHttpUrl("not a url")).rejects.toThrow(/not a valid URL/);
  });
  it("rejects localhost", async () => {
    await expect(assertPublicHttpUrl("http://localhost:6379/")).rejects.toThrow(/localhost/);
  });
  it("rejects IP-literal internal targets without DNS", async () => {
    await expect(assertPublicHttpUrl("http://169.254.169.254/latest/meta-data/")).rejects.toThrow(
      /not public/,
    );
    await expect(assertPublicHttpUrl("http://127.0.0.1:5432/")).rejects.toThrow(/not public/);
    await expect(assertPublicHttpUrl("http://[::1]/")).rejects.toThrow(/not public/);
    await expect(assertPublicHttpUrl("http://10.1.2.3/x")).rejects.toThrow(/not public/);
  });
  it("accepts a public IP-literal URL", async () => {
    await expect(assertPublicHttpUrl("https://1.1.1.1/")).resolves.toBeInstanceOf(URL);
  });
});
