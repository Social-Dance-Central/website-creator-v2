// @vitest-environment node
import { describe, it, expect, vi, afterEach } from "vitest";
import { ssrfBlockReason, fetchWithSsrfPolicy } from "../ssrf.js";

describe("ssrfBlockReason", () => {
  it.each([
    "https://cdn.example.com/a.jpg",
    "https://93.184.216.34/a.jpg",
    "https://[2606:4700::6810:84e5]/a.jpg",
    "https://[::ffff:5db8:d822]/a.jpg", // mapped 93.184.216.34
  ])("allows public https URL %s", (url) => {
    expect(ssrfBlockReason(url)).toBeNull();
  });

  it.each([
    ["http://example.com/a.jpg", /only https/],
    ["ftp://example.com/a.jpg", /only https/],
    ["not a url", /invalid URL/],
    ["https://localhost/a", /not publicly routable/],
    ["https://api.localhost/a", /not publicly routable/],
    ["https://db.internal/a", /not publicly routable/],
    ["https://printer.local/a", /not publicly routable/],
    ["https://0.0.0.0/a", /not publicly routable/],
    ["https://127.0.0.1/a", /not publicly routable/],
    ["https://2130706433/a", /not publicly routable/], // decimal 127.0.0.1, normalised by URL
    ["https://10.1.2.3/a", /not publicly routable/],
    ["https://172.16.0.1/a", /not publicly routable/],
    ["https://172.31.255.255/a", /not publicly routable/],
    ["https://192.168.0.1/a", /not publicly routable/],
    ["https://169.254.169.254/latest/meta-data", /not publicly routable/],
    ["https://[::1]/a", /not publicly routable/],
    ["https://[::]/a", /not publicly routable/],
    ["https://[fd00::1]/a", /not publicly routable/],
    ["https://[fc00::1]/a", /not publicly routable/],
    ["https://[fe80::1]/a", /not publicly routable/],
    ["https://[::ffff:127.0.0.1]/a", /not publicly routable/],
    ["https://[::ffff:7f00:1]/a", /not publicly routable/],
    ["https://[::ffff:a9fe:a9fe]/a", /not publicly routable/], // mapped 169.254.169.254
  ])("blocks %s", (url, reason) => {
    expect(ssrfBlockReason(url)).toMatch(reason);
  });

  it("does not block public 172.x outside 172.16/12", () => {
    expect(ssrfBlockReason("https://172.32.0.1/a")).toBeNull();
    expect(ssrfBlockReason("https://172.15.0.1/a")).toBeNull();
  });
});

describe("fetchWithSsrfPolicy", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  function response(status: number, location?: string): Response {
    return new Response(null, { status, headers: location ? { location } : {} });
  }

  it("rejects a blocked initial URL without calling fetch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchWithSsrfPolicy("https://10.0.0.1/x")).rejects.toThrow(/Refusing to fetch/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("always requests with redirect: manual and preserves other init fields", async () => {
    const fetchMock = vi.fn(() => Promise.resolve(response(200)));
    vi.stubGlobal("fetch", fetchMock);
    const signal = new AbortController().signal;
    await fetchWithSsrfPolicy("https://cdn.test/a", { method: "HEAD", signal, redirect: "follow" });
    expect(fetchMock).toHaveBeenCalledWith("https://cdn.test/a", { method: "HEAD", signal, redirect: "manual" });
  });

  it("follows relative and absolute redirects to public hosts, re-checking each hop", async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url === "https://cdn.test/a") return Promise.resolve(response(301, "/b"));
      if (url === "https://cdn.test/b") return Promise.resolve(response(302, "https://other.test/c"));
      if (url === "https://other.test/c") return Promise.resolve(response(200));
      throw new Error(`unexpected ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    const res = await fetchWithSsrfPolicy("https://cdn.test/a");
    expect(res.status).toBe(200);
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      "https://cdn.test/a", "https://cdn.test/b", "https://other.test/c",
    ]);
  });

  it("refuses a redirect into a private network and never requests it", async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url === "https://cdn.test/a") return Promise.resolve(response(302, "https://[::1]/admin"));
      throw new Error(`unexpected ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchWithSsrfPolicy("https://cdn.test/a")).rejects.toThrow(/\[::1\].*not publicly routable/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("gives up after 3 redirect hops", async () => {
    const fetchMock = vi.fn((url: string) => Promise.resolve(response(302, `${url}/next`)));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchWithSsrfPolicy("https://cdn.test/a")).rejects.toThrow(/Too many redirects/);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("rejects a redirect without a location header", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(response(302))));
    await expect(fetchWithSsrfPolicy("https://cdn.test/a")).rejects.toThrow(/no location/);
  });
});
