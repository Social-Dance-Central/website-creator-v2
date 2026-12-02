// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { provisionTicketDatabase, readTicketDoorList, tursoPlatformConfig, TursoPlatformError } from "../turso-platform.js";

const PAGE = "3F2504E0-4F89-11D3-9A0C-0305E82C3301";
const NAME = "sdc-tickets-3f2504e04f8911d39a0c0305e82c3301";
const config = { token: "platform-token", org: "socialdance", group: "default" };
const HOST = NAME + "-socialdance.aws-eu-west-1.turso.io";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

/** A fake Turso Platform API: does the database exist yet? */
function fakeTurso(options: { exists: boolean; createStatus?: number; hostname?: string }) {
  const calls: { method: string; url: string; body?: string; auth?: string }[] = [];
  const fetchFn = vi.fn(async (url: string, init: RequestInit) => {
    const method = init.method ?? "GET";
    calls.push({ method, url, body: typeof init.body === "string" ? init.body : undefined, auth: (init.headers as Record<string, string>).Authorization });
    const base = "https://api.turso.tech/v1/organizations/socialdance/databases";
    const db = { database: { Name: NAME, DbId: "db-1", Hostname: options.hostname ?? HOST } };
    if (method === "GET" && url === `${base}/${NAME}`) return options.exists ? json(db) : json({ error: "database not found" }, 404);
    if (method === "POST" && url === base) return options.createStatus ? json({ error: "quota exceeded" }, options.createStatus) : json(db);
    if (method === "POST" && url === `${base}/${NAME}/auth/rotate`) return new Response(null, { status: 200 });
    if (method === "POST" && url === `${base}/${NAME}/auth/tokens?expiration=never&authorization=full-access`) return json({ jwt: "db-token" });
    return json({ error: "unexpected" }, 500);
  });
  return { fetchFn, calls };
}

describe("turso platform: ticket databases", () => {
  it("is off without a Platform token and an organization", () => {
    expect(tursoPlatformConfig({})).toBeNull();
    expect(tursoPlatformConfig({ TURSO_PLATFORM_API_TOKEN: "t" })).toBeNull();
    expect(tursoPlatformConfig({ TURSO_PLATFORM_API_TOKEN: "t", TURSO_ORG: "org" })).toEqual({ token: "t", org: "org", group: "default" });
    expect(tursoPlatformConfig({ TURSO_PLATFORM_API_TOKEN: "t", TURSO_ORG: "org", TURSO_GROUP: "eu" })?.group).toBe("eu");
  });

  it("creates the site's database in the group, then a full-access token", async () => {
    const t = fakeTurso({ exists: false });
    const db = await provisionTicketDatabase(PAGE, config, { fetchFn: t.fetchFn });
    expect(db).toEqual({ name: NAME, url: "libsql://" + HOST, token: "db-token", created: true });
    expect(t.calls.map((c) => c.method + " " + c.url.replace("https://api.turso.tech/v1/organizations/socialdance/databases", ""))).toEqual([
      "GET /" + NAME,
      "POST ",
      "POST /" + NAME + "/auth/tokens?expiration=never&authorization=full-access",
    ]);
    expect(JSON.parse(t.calls[1]?.body ?? "{}")).toEqual({ name: NAME, group: "default" });
    expect(t.calls.every((c) => c.auth === "Bearer platform-token")).toBe(true);
  });

  it("finds an existing database and only mints a token (rotating the old ones when asked)", async () => {
    const t = fakeTurso({ exists: true });
    expect(await provisionTicketDatabase(PAGE, config, { fetchFn: t.fetchFn })).toMatchObject({ created: false, token: "db-token" });
    expect(t.calls.some((c) => c.url.endsWith("/auth/rotate"))).toBe(false);
    const r = fakeTurso({ exists: true });
    await provisionTicketDatabase(PAGE, config, { fetchFn: r.fetchFn, rotate: true });
    expect(r.calls.map((c) => c.url.split("/").slice(-2).join("/"))).toEqual([
      "databases/" + NAME, "auth/rotate", "auth/tokens?expiration=never&authorization=full-access",
    ]);
  });

  it("reports Turso's refusal and never trusts a host outside turso.io", async () => {
    await expect(provisionTicketDatabase(PAGE, config, { fetchFn: fakeTurso({ exists: false, createStatus: 403 }).fetchFn }))
      .rejects.toThrow(new TursoPlatformError("Turso could not create the database (403: quota exceeded)", 403));
    await expect(provisionTicketDatabase(PAGE, config, { fetchFn: fakeTurso({ exists: true, hostname: "evil.example.com" }).fetchFn }))
      .rejects.toThrow("Turso answered without a database address");
  });
});

describe("turso platform: door list", () => {
  const base = "https://api.turso.tech/v1/organizations/socialdance/databases";
  const txt = (value: string | null) => (value === null ? { type: "null" } : { type: "text", value });
  const int = (value: number | null) => (value === null ? { type: "null" } : { type: "integer", value: String(value) });

  function fakeDb(pipeline: (body: string) => Response, exists = true) {
    const calls: { method: string; url: string; body?: string; auth?: string }[] = [];
    const fetchFn = vi.fn(async (url: string, init: RequestInit) => {
      const method = init.method ?? "GET";
      const body = typeof init.body === "string" ? init.body : undefined;
      calls.push({ method, url, body, auth: (init.headers as Record<string, string>).Authorization });
      if (method === "GET" && url === `${base}/${NAME}`) return exists ? json({ database: { Name: NAME, Hostname: HOST } }) : json({ error: "not found" }, 404);
      if (method === "POST" && url === `${base}/${NAME}/auth/tokens?expiration=5m&authorization=read-only`) return json({ jwt: "read-token" });
      if (method === "POST" && url === `https://${HOST}/v2/pipeline`) return pipeline(body ?? "");
      return json({ error: "unexpected" }, 500);
    });
    return { fetchFn, calls };
  }

  it("reads the section's tickets with a 5-minute read-only token", async () => {
    const db = fakeDb(() => json({ results: [{ type: "ok", response: { result: { rows: [
      [txt("K7QX3M9AB2"), txt("Bea Buyer"), txt(null), txt("Full pass"), txt("Full"), txt("Follower"), txt("valid"), int(null), txt("Bea Buyer"), txt("bea@fest.test"), int(1796239487536)],
      [txt("ZZZZZ00000"), txt("Fred"), txt("fred@fest.test"), txt("Party pass"), txt(null), txt("Leader"), txt("void"), int(1796239500000), txt(null), txt("bea@fest.test"), int(1796239487537)],
    ] } } }, { type: "ok" }] }));
    const tickets = await readTicketDoorList(PAGE, "section-1", config, { fetchFn: db.fetchFn });
    expect(tickets).toEqual([
      { number: "K7QX3M9AB2", holderName: "Bea Buyer", holderEmail: null, passName: "Full pass", passKind: "Full", role: "Follower", status: "valid", checkedInAt: null, buyerName: "Bea Buyer", buyerEmail: "bea@fest.test", boughtAt: 1796239487536 },
      { number: "ZZZZZ00000", holderName: "Fred", holderEmail: "fred@fest.test", passName: "Party pass", passKind: null, role: "Leader", status: "void", checkedInAt: 1796239500000, buyerName: null, buyerEmail: "bea@fest.test", boughtAt: 1796239487537 },
    ]);
    const query = db.calls.find((c) => c.url.endsWith("/v2/pipeline"));
    expect(query?.auth).toBe("Bearer read-token");
    expect(query?.body).toContain('"value":"section-1"');
    expect(query?.body).toContain("WHERE t.store_id = ?");
    expect(db.calls.some((c) => c.url.includes("full-access"))).toBe(false);
  });

  it("is an empty list before the first sale (no tables yet)", async () => {
    const db = fakeDb(() => json({ results: [{ type: "error", error: { message: "SQLite input error: no such table: tickets" } }] }));
    expect(await readTicketDoorList(PAGE, "section-1", config, { fetchFn: db.fetchFn })).toEqual([]);
  });

  it("says so when the site has no ticket database, or the database fails", async () => {
    await expect(readTicketDoorList(PAGE, "s", config, { fetchFn: fakeDb(() => json({}), false).fetchFn })).rejects.toThrow(/no ticket database yet/);
    await expect(readTicketDoorList(PAGE, "s", config, { fetchFn: fakeDb(() => json({}, 500)).fetchFn })).rejects.toBeInstanceOf(TursoPlatformError);
    await expect(readTicketDoorList(PAGE, "s", config, { fetchFn: fakeDb(() => json({ results: [{ type: "error", error: { message: "boom" } }] })).fetchFn })).rejects.toThrow(/could not be read/);
  });
});
