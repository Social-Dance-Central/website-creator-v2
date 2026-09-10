// @vitest-environment node
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";
const { lookup, request, responses } = vi.hoisted(() => ({
  lookup: vi.fn(), request: vi.fn(), responses: [] as Array<{ status: number; headers?: Record<string, string>; chunks?: Buffer[] }>,
}));
vi.mock("node:dns/promises", () => ({ lookup }));
vi.mock("node:http", () => ({ request }));
vi.mock("node:https", () => ({ request }));
import { safeFetch } from "../safe-download.js";
beforeEach(() => {
  vi.clearAllMocks(); responses.length = 0;
  lookup.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
  request.mockImplementation((_url, _options, callback) => {
    const req = new EventEmitter() as EventEmitter & { end: () => void };
    req.end = () => {
      const fixture = responses.shift();
      if (!fixture) throw new Error("Unexpected request");
      const body = Readable.from(fixture.chunks ?? []);
      Object.assign(body, { statusCode: fixture.status, headers: fixture.headers ?? {} });
      callback(body);
    };
    return req;
  });
});
describe("download transport boundary", () => {
  it("pins the request to a validated address while retaining the TLS hostname", async () => {
    responses.push({ status: 200, chunks: [Buffer.from("image")] });
    expect(await (await safeFetch("https://images.example/photo")).text()).toBe("image");
    expect(request.mock.calls[0]?.[0].hostname).toBe("images.example");
    const options = request.mock.calls[0]?.[1];
    const callback = vi.fn();
    options.lookup("images.example", {}, callback);
    expect(callback).toHaveBeenCalledWith(null, "8.8.8.8", 4);
    expect(options.agent).toBe(false);
  });
  it("rejects a redirect to a private address before opening another connection", async () => {
    responses.push({ status: 302, headers: { location: "http://127.0.0.1/admin" } });
    await expect(safeFetch("https://images.example/photo")).rejects.toThrow("not publicly routable");
    expect(request).toHaveBeenCalledTimes(1);
  });
  it("bounds actual streamed bytes even when Content-Length is absent", async () => {
    responses.push({ status: 200, chunks: [Buffer.alloc(3), Buffer.alloc(3)] });
    await expect(safeFetch("https://images.example/photo", { maxBytes: 5 })).rejects.toThrow("byte limit");
  });
  it("limits redirect loops", async () => {
    for (let i = 0; i < 4; i++) responses.push({ status: 302, headers: { location: "/again" } });
    await expect(safeFetch("https://images.example/photo")).rejects.toThrow("Too many download redirects");
    expect(request).toHaveBeenCalledTimes(4);
  });
});
