/**
 * The bucket key of a client address for every per-IP limiter on the editor host
 * (express-rate-limit in server/web, the collab server's flush/session limiter).
 *
 * IPv4 is keyed as is; IPv6 by its /64 (the smallest network a subscriber or a VPS is
 * handed, so one visitor cannot mint a fresh bucket per address by rotating the low
 * 64 bits); an IPv4-mapped IPv6 address (`::ffff:a.b.c.d`, what a dual-stack socket
 * reports for an IPv4 peer) as the IPv4 address it carries.
 *
 * The exported site's server.js cannot import this module (it is one standalone
 * program), so it carries its own copy, `limiterKey` in
 * server/worker/templates/server/core.mjs. The two must stay identical:
 * server/shared/__tests__/limiter-key.parity.test.ts runs both over the same addresses.
 */
export function limiterKey(ip: string | undefined | null): string {
  const address = (ip || "unknown").split("%")[0]?.toLowerCase() ?? "unknown";
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(address);
  if (mapped?.[1]) return mapped[1];
  if (!address.includes(":")) return address;
  // An embedded IPv4 tail is always inside the low 64 bits, which the key drops.
  const halves = address.replace(/\d+\.\d+\.\d+\.\d+$/, "0:0").split("::");
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length > 1 && halves[1] ? halves[1].split(":") : [];
  const groups = halves.length > 1
    ? [...head, ...new Array<string>(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail]
    : head;
  return groups
    .slice(0, 4)
    .map((group) => (parseInt(group, 16) || 0).toString(16))
    .join(":");
}
