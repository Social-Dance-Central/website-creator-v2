// @vitest-environment node
/**
 * Behaviour of the published app's GET /api/v1/app-backend/health. The checklist
 * function is lifted verbatim out of the assembled server.js (between its
 * APP_BACKEND_HEALTH markers) and run with a mocked fetch, so these tests exercise
 * the exact code every exported server.js ships.
 */
import { describe, expect, it, vi } from "vitest";
import { createECDH } from "node:crypto";
import { EXPRESS_SERVER_TEMPLATE, generateServerJs, type AppBackendServerConfig } from "../scaffold.js";
import { APP_BACKEND_TABLES, EXPECTED_APP_SCHEMA_VERSION } from "../../../shared/app-backend.js";

interface HealthItem { id: string; status: "ok" | "fail" | "skip"; code: string; message: string; detail?: string }
interface HealthResult { configured: boolean; notifications: boolean; expectedSchemaVersion: number | null; items: HealthItem[] }
type Health = (config: object, env: Record<string, string | undefined>, deps: { fetch: typeof fetch; createECDH: typeof createECDH }) => Promise<HealthResult>;

// Cut from the assembled server.js (the part lives in ../server/app-backend-health.mjs).
const template = EXPRESS_SERVER_TEMPLATE;
const start = template.indexOf("// ---APP_BACKEND_HEALTH_START---");
const end = template.indexOf("// ---APP_BACKEND_HEALTH_END---");
// The checklist reads bodies with the program's one capped reader (../server/core.mjs), lifted verbatim too.
const readCapped = template.slice(template.indexOf("// ---READ_CAPPED_START---"), template.indexOf("// ---READ_CAPPED_END---"));
// eslint-disable-next-line @typescript-eslint/no-implied-eval -- evaluates our own template source, not input
const appBackendHealth = new Function(`${readCapped}\n${template.slice(start, end)}\nreturn appBackendHealth;`)() as Health;

const URL_ = "https://abcdefghijklmnopqrst.supabase.co";
const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
const PUBLIC_KEY = ecdh.getPublicKey().toString("base64url");
const PRIVATE_KEY = ecdh.getPrivateKey().toString("base64url");
const SERVICE_KEY = "sb_secret_service";

const config: AppBackendServerConfig = {
  url: URL_,
  anonKey: "sb_publishable_anon",
  pushPublicKey: PUBLIC_KEY,
  notifications: true,
  liveScores: false,
  expectedSchemaVersion: EXPECTED_APP_SCHEMA_VERSION,
  tables: APP_BACKEND_TABLES,
};
const env = { APP_SUPABASE_SERVICE_KEY: SERVICE_KEY, VAPID_PRIVATE_KEY: PRIVATE_KEY };

const href = (input: string | URL | Request): string => (input instanceof Request ? input.url : input.toString());
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

type Overrides = Partial<Record<"users" | "settings" | "version" | "rls", () => Response | Promise<Response>>>;
function project(overrides: Overrides = {}) {
  return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = href(input);
    expect(url.startsWith(`${URL_}/`)).toBe(true);
    expect(init?.redirect).toBe("manual");
    if (url.includes("/auth/v1/admin/users")) return (overrides.users ?? (() => json({ users: [] })))();
    if (url.endsWith("/auth/v1/settings")) return (overrides.settings ?? (() => json({ external: { anonymous_users: true, email: true }, mailer_autoconfirm: false })))();
    if (url.includes("/rest/v1/app_schema_version")) return (overrides.version ?? (() => json([{ version: EXPECTED_APP_SCHEMA_VERSION }])))();
    if (url.endsWith("/rest/v1/rpc/app_rls_status")) {
      return (overrides.rls ?? (() => json(APP_BACKEND_TABLES.map((t) => ({ table_name: t, rls_enabled: true })))))();
    }
    throw new Error(`unexpected ${url}`);
  });
}

async function run(opts: { config?: object; env?: Record<string, string | undefined>; fetch?: ReturnType<typeof project> } = {}) {
  const fetchMock = opts.fetch ?? project();
  const result = await appBackendHealth(opts.config ?? config, opts.env ?? env, { fetch: fetchMock as unknown as typeof fetch, createECDH });
  const byId = Object.fromEntries(result.items.map((i) => [i.id, i]));
  return { result, byId, fetchMock };
}

describe("app backend health (published server.js)", () => {
  it("passes every item for a fully set-up festival project", async () => {
    const { result, byId } = await run();
    expect(result).toMatchObject({ configured: true, notifications: true, expectedSchemaVersion: EXPECTED_APP_SCHEMA_VERSION });
    expect(Object.keys(byId)).toEqual(["config", "service_key", "anon_key", "anonymous_sign_ins", "email_sign_in", "email_confirm", "schema", "rls", "push_keys"]);
    for (const item of result.items) expect(item.status, item.id).toBe("ok");
  });

  it("never leaks a secret or a raw upstream body in its output", async () => {
    const leaky = project({ users: () => json({ msg: `echo ${SERVICE_KEY}` }, 500) });
    const { result } = await run({ fetch: leaky });
    const text = JSON.stringify(result);
    expect(text).not.toContain(SERVICE_KEY);
    expect(text).not.toContain(PRIVATE_KEY);
    expect(text).not.toContain("echo");
  });

  it("sends the service key only to the baked project, never with redirects followed", async () => {
    const { fetchMock } = await run();
    const withService = fetchMock.mock.calls.filter(([, init]) => (init?.headers as Record<string, string>).apikey === SERVICE_KEY);
    expect(withService.map(([u]) => href(u).slice(0, URL_.length))).toEqual(withService.map(() => URL_));
  });

  it("reports not configured (and calls nothing) without baked settings", async () => {
    const { result, byId, fetchMock } = await run({ config: {} });
    expect(result.configured).toBe(false);
    expect(byId.config).toMatchObject({ status: "fail", code: "not_configured" });
    expect(byId.schema?.status).toBe("skip");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a baked URL that is not a Supabase project (defense in depth)", async () => {
    const { byId, fetchMock } = await run({ config: { ...config, url: "https://169.254.169.254" } });
    expect(byId.config?.code).toBe("not_configured");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("flags a missing, public or rejected service key", async () => {
    expect((await run({ env: { ...env, APP_SUPABASE_SERVICE_KEY: "" } })).byId.service_key?.code).toBe("missing");
    expect((await run({ env: { ...env, APP_SUPABASE_SERVICE_KEY: "sb_publishable_x" } })).byId.service_key?.code).toBe("not_secret");
    const rejected = await run({ fetch: project({ users: () => json({ message: "Invalid API key" }, 401) }) });
    expect(rejected.byId.service_key?.code).toBe("rejected");
    expect(rejected.byId.schema?.status).toBe("skip");
    expect(rejected.byId.rls?.status).toBe("skip");
  });

  it("reports disabled anonymous / email sign-ins from the project's auth settings", async () => {
    const { byId } = await run({ fetch: project({ settings: () => json({ external: { anonymous_users: false, email: false } }) }) });
    expect(byId.anonymous_sign_ins?.code).toBe("disabled");
    expect(byId.email_sign_in?.code).toBe("disabled");
  });

  it("fails when Confirm email is off (mailer_autoconfirm): anyone could register an organizer's address", async () => {
    const off = await run({ fetch: project({ settings: () => json({ external: { anonymous_users: true, email: true }, mailer_autoconfirm: true }) }) });
    expect(off.byId.email_confirm).toMatchObject({ status: "fail", code: "autoconfirm" });
    expect(off.byId.email_confirm?.message).toContain("Turn on Confirm email");
    // Everything else still passes: only this item fails.
    expect(off.result.items.filter((i) => i.status !== "ok").map((i) => i.id)).toEqual(["email_confirm"]);
    const unknown = await run({ fetch: project({ settings: () => json({ external: { anonymous_users: true, email: true } }) }) });
    expect(unknown.byId.email_confirm).toMatchObject({ status: "fail", code: "unknown" });
    const noKey = await run({ fetch: project({ settings: () => json({ message: "Invalid API key" }, 401) }) });
    expect(noKey.byId.email_confirm?.status).toBe("skip");
  });

  it("detects a missing, outdated or newer schema", async () => {
    expect((await run({ fetch: project({ version: () => json({ code: "PGRST205" }, 404) }) })).byId.schema?.code).toBe("missing");
    expect((await run({ fetch: project({ version: () => json([{ version: 0 }]) }) })).byId.schema?.code).toBe("outdated");
    expect((await run({ fetch: project({ version: () => json([{ version: 99 }]) }) })).byId.schema?.code).toBe("newer");
    // Key accepted by Auth, but no table grant (current Supabase projects): name it.
    const noAccess = (await run({ fetch: project({ version: () => json({ code: "42501", message: "permission denied for table app_schema_version" }, 403) }) })).byId.schema;
    expect(noAccess).toMatchObject({ status: "fail", code: "no_access", detail: "HTTP 403" });
  });

  it("names app tables without RLS or missing", async () => {
    const off = await run({ fetch: project({ rls: () => json(APP_BACKEND_TABLES.map((t) => ({ table_name: t, rls_enabled: t !== "bookmarks" }))) }) });
    expect(off.byId.rls).toMatchObject({ status: "fail", code: "disabled", detail: "bookmarks" });
    const missing = await run({ fetch: project({ rls: () => json([]) }) });
    expect(missing.byId.rls?.code).toBe("missing_tables");
  });

  it("checks the VAPID private key against the baked public key", async () => {
    expect((await run({ env: { ...env, VAPID_PRIVATE_KEY: "" } })).byId.push_keys?.code).toBe("missing_private");
    expect((await run({ config: { ...config, pushPublicKey: "" } })).byId.push_keys?.code).toBe("missing_public");
    expect((await run({ env: { ...env, VAPID_PRIVATE_KEY: "not-a-key" } })).byId.push_keys?.code).toBe("invalid_private");
    const other = createECDH("prime256v1");
    other.generateKeys();
    expect((await run({ env: { ...env, VAPID_PRIVATE_KEY: other.getPrivateKey().toString("base64url") } })).byId.push_keys?.code).toBe("mismatch");
    expect((await run({ env: { ...env, VAPID_SUBJECT: "not-a-subject" } })).byId.push_keys?.code).toBe("invalid_subject");
    expect((await run({ env: { ...env, VAPID_SUBJECT: "mailto:team@fest.es" } })).byId.push_keys?.code).toBe("ok");
  });

  it("treats a redirect or an unreachable project as a failure", async () => {
    const redirect = await run({ fetch: project({ settings: () => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/" } }) }) });
    expect(redirect.byId.anon_key?.code).toBe("redirect");
    const down = await run({ fetch: project({ settings: () => Promise.reject(new TypeError("fetch failed")) }) });
    expect(down.byId.anon_key?.code).toBe("network");
  });

  it("stops reading an answer past 256 KB instead of buffering it whole (SEC-PUB-3)", async () => {
    let pulled = 0;
    const endless = () => new Response(new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        if (pulled > 1000) { controller.close(); return; }
        controller.enqueue(new Uint8Array(64 * 1024).fill(0x20));
      },
    }), { status: 200, headers: { "content-type": "application/json" } });
    const { result } = await run({ fetch: project({ version: endless }) });
    // The over-cap answer has no JSON: the schema check fails instead of passing.
    expect(result.items.find((i) => i.id === "schema")?.status).toBe("fail");
    // 256 KB is 4 chunks of 64 KiB: it stopped a few chunks past the cap, not after 64 MB.
    expect(pulled).toBeLessThan(10);
  });
});

describe("generateServerJs app backend wiring", () => {
  it("bakes the public config (the route and its CORS are in express-server.runtime.test.ts)", () => {
    const js = generateServerJs("", [], [], {}, "", config);
    expect(js).toContain(`const APP_BACKEND = ${JSON.stringify(config)};`);
    expect(generateServerJs()).toContain("const APP_BACKEND = {};");
  });

  it("bakes the reminder plan into the push dispatcher's deps", () => {
    const plan = { leadMinutes: 10, sessions: [{ key: "sec/s1", at: 1, title: "T", body: "B", url: "/" }] };
    const js = generateServerJs("", [], [], {}, "", config, {}, plan);
    expect(js).toContain(`const APP_REMINDERS = ${JSON.stringify(plan)};`);
    expect(js).toContain("reminders: APP_REMINDERS");
    expect(generateServerJs()).toContain("const APP_REMINDERS = {};");
  });

  it("reads the app's secrets with bracket notation only (Railpack treats dot reads as build secrets)", () => {
    const js = generateServerJs();
    for (const name of ["APP_SUPABASE_SERVICE_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"]) {
      expect(js).toContain(`env["${name}"]`);
      expect(js).not.toContain(`env.${name}`);
    }
  });
});
