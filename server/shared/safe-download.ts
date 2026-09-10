import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";

const blocked = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0",8],["10.0.0.0",8],["100.64.0.0",10],["127.0.0.0",8],
  ["169.254.0.0",16],["172.16.0.0",12],["192.0.0.0",24],["192.0.2.0",24],
  ["192.168.0.0",16],["198.18.0.0",15],["198.51.100.0",24],["203.0.113.0",24],
  ["224.0.0.0",4],["240.0.0.0",4],
] as const) blocked.addSubnet(address, prefix, "ipv4");
const globalV6 = new BlockList(); globalV6.addSubnet("2000::", 3, "ipv6");
for (const [address, prefix] of [["2001::",23],["2001:db8::",32],["2002::",16]] as const) blocked.addSubnet(address, prefix, "ipv6");

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  return family === 6 && globalV6.check(address, "ipv6") && !blocked.check(address, "ipv6");
}

/** Validate every DNS answer; callers pin the connection to one validated answer. */
export async function resolvePublicUrl(raw: string): Promise<{ url: URL; address: string; family: 4 | 6 }> {
  const url = new URL(raw);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error("Only public HTTP(S) URLs are allowed");
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const literalFamily = isIP(hostname);
  const answers = literalFamily ? [{ address: hostname, family: literalFamily }] : await lookup(hostname, { all: true, verbatim: true });
  if (!answers.length || answers.some(answer => !isPublicAddress(answer.address))) throw new Error("Destination is not publicly routable");
  const first = answers[0];
  if (!first) throw new Error("Destination has no public address");
  return { url, address: first.address, family: first.family as 4 | 6 };
}

/** Bounded download with DNS pinning and complete redirect revalidation. No cookies or credentials. */
export async function safeFetch(raw: string, options: { signal?: AbortSignal; maxBytes?: number; timeoutMs?: number; method?: "GET" | "HEAD" } = {}): Promise<Response> {
  const deadline = AbortSignal.timeout(options.timeoutMs ?? 20_000);
  const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
  const maxBytes = options.maxBytes ?? 10 * 1024 * 1024;
  let next = raw;
  for (let hop = 0; hop <= 3; hop++) {
    const resolved = await new Promise<Awaited<ReturnType<typeof resolvePublicUrl>>>((resolve, reject) => {
      const abort = () => { reject(new Error("Download timed out")); };
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) abort();
      else void resolvePublicUrl(next).then(resolve, reject).finally(() => { signal.removeEventListener("abort", abort); });
    });
    const { url, address, family } = resolved;
    const result = await new Promise<{ status: number; headers: Headers; body: Buffer }>((resolve, reject) => {
      const request = url.protocol === "https:" ? httpsRequest : httpRequest;
      const req = request(url, {
        method: options.method ?? "GET", signal, agent: false, family,
        // No second DNS lookup: TLS still verifies the original URL's hostname.
        lookup: (_host, _options, callback) => { callback(null, address, family); },
        headers: { "accept-encoding": "identity" },
      }, response => {
        const status = response.statusCode ?? 502;
        const headers = new Headers();
        for (const [name, value] of Object.entries(response.headers)) {
          if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
        }
        if (status >= 300 && status < 400 && headers.has("location")) {
          response.destroy(); resolve({ status, headers, body: Buffer.alloc(0) }); return;
        }
        if (Number(headers.get("content-length")) > maxBytes) {
          response.destroy(); reject(new Error("Download exceeds byte limit")); return;
        }
        const chunks: Buffer[] = []; let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) { response.destroy(); reject(new Error("Download exceeds byte limit")); }
          else chunks.push(chunk);
        });
        response.on("error", reject);
        response.on("aborted", () => { reject(new Error("Download interrupted")); });
        response.on("end", () => { resolve({ status, headers, body: Buffer.concat(chunks) }); });
      });
      req.on("error", reject); req.end();
    });
    if (result.status >= 300 && result.status < 400 && result.headers.has("location")) {
      const location = result.headers.get("location");
      if (!location) throw new Error("Missing redirect destination");
      next = new URL(location, url).href; continue;
    }
    return new Response(options.method === "HEAD" || [204,205,304].includes(result.status) ? null : new Uint8Array(result.body), { status: result.status, headers: result.headers });
  }
  throw new Error("Too many download redirects");
}
