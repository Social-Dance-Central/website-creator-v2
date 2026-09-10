// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
const { lookupMock } = vi.hoisted(() => ({ lookupMock: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup: lookupMock }));
import { isPublicAddress, resolvePublicUrl } from "../safe-download.js";
describe("public download destinations", () => {
  it.each(["127.0.0.1","10.2.3.4","169.254.169.254","172.16.1.1","192.168.1.1","100.64.0.1","::1","::ffff:127.0.0.1","fc00::1","fe80::1","2002:7f00:1::","2001:db8::1"])("rejects private/reserved %s", address => {
    expect(isPublicAddress(address)).toBe(false);
  });
  it.each(["1.1.1.1","8.8.8.8","2606:4700:4700::1111"])("accepts public %s", address => { expect(isPublicAddress(address)).toBe(true); });
  it("rejects a public name resolving to a private address or mixed answers", async () => {
    lookupMock.mockResolvedValue([{ address: "1.1.1.1", family: 4 },{ address: "127.0.0.1", family: 4 }]);
    await expect(resolvePublicUrl("https://images.example.test/a.jpg")).rejects.toThrow("publicly routable");
  });
  it("returns the validated address for a pinned connection", async () => {
    lookupMock.mockResolvedValue([{ address: "1.1.1.1", family: 4 }]);
    expect(await resolvePublicUrl("https://images.example.test/a.jpg")).toMatchObject({ address: "1.1.1.1", family: 4 });
  });
  it.each(["file:///etc/passwd","ftp://example.test/a","https://user:password@example.test/a","http://2130706433/a","http://[::1]/a"])("rejects unsafe URL %s", async url => {
    await expect(resolvePublicUrl(url)).rejects.toThrow();
  });
});
