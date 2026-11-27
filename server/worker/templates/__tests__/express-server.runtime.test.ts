// @vitest-environment node
/**
 * Runtime harness for the exported site's Express server (server.js, assembled from
 * server/worker/templates/server/*.mjs). The file name is historical (the template was once a
 * single `express-server.mjs`).
 *
 * The template ships as `server.js` in every exported site, so this test renders
 * it EXACTLY as the generator does (generateServerJs: the real marker substitution),
 * writes it into a temp "site" next to a real `dist/` (index.html, a page, hashed assets,
 * version.json, sw.js, 404.html), imports it and drives it with real HTTP requests.
 *
 * Seams (the shipped file is untouched):
 *  - the template always `listen()`s on import, so PORT=0 is set and the http server is
 *    captured through `http.createServer`; the bound port is read from it;
 *  - every outbound call (the festival's Supabase/REST project, the live-scores URL, Resend)
 *    goes through the global `fetch`, which is replaced per site by a recorded fake;
 *  - `web-push` is not an editor dependency (only the export package has it), so the temp
 *    site gets a tiny fake `web-push` package whose `sendNotification` calls a test hook;
 *  - the exported site runs on Express 4 (server/worker/export-package), the editor on
 *    Express 5, so the temp site's `express` is linked to the pinned `express-4-export`.
 *
 * The marker-block unit tests (app-backend-health / app-push / wristband-profile) keep
 * covering their functions in isolation; this file covers the ROUTES, ordering, headers
 * and limiters that wire them together.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import http from "node:http";
import { createECDH } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AddressInfo } from "node:net";
import request from "supertest";
import { generateServerJs, type AppBackendServerConfig, type ProfilePageConfig, type ScheduledBlogEntry } from "../scaffold.js";
import type { ReminderPlan } from "../../../shared/reminder-plan.js";
import { EXPECTED_APP_SCHEMA_VERSION } from "../../../shared/app-backend.js";

// ── fixtures ──────────────────────────────────────────────────────────────────

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");

const SUPABASE = "https://abcdefghijklmnopqrst.supabase.co";
const PROFILE_PAGE: ProfilePageConfig = { siteName: "Fest <App>", logo: "", lang: "es", accent: "#1b62f3", fontHeading: "Outfit", teams: [], artists: [] };
// Same Crockford alphabet + odd weights as src/lib/public/wristband-id.ts (not importable from the
// server project); wristband-profile.test.ts and the app's own tests pin the contract.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const wristbandCheckChar = (body: string): string =>
  ALPHABET.charAt([1, 3, 5, 7, 9, 11, 13].reduce((sum, weight, i) => sum + ALPHABET.indexOf(body.charAt(i)) * weight, 0) % 32);
const ID_A = "7K3M9QX2"; // valid id (check character included)
const ID_B = `ABCDEFG${wristbandCheckChar("ABCDEFG")}`;
const ID_C = `HJKMNPQ${wristbandCheckChar("HJKMNPQ")}`; // valid but unknown to the project
const SLUG_LIKE_PAGE = ID_B; // a page whose slug is a valid wristband id

const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
const VAPID_PRIVATE = ecdh.getPrivateKey().toString("base64url");
const VAPID_PUBLIC = ecdh.getPublicKey().toString("base64url");

const BACKEND: AppBackendServerConfig = {
  url: SUPABASE,
  anonKey: "sb_publishable_anon",
  pushPublicKey: VAPID_PUBLIC,
  notifications: true,
  liveScores: false,
  expectedSchemaVersion: EXPECTED_APP_SCHEMA_VERSION,
  tables: ["t1"],
};
const SECRETS = { APP_SUPABASE_SERVICE_KEY: "sb_secret_service", VAPID_PRIVATE_KEY: VAPID_PRIVATE };

const DIST_FILES: Record<string, string> = {
  "index.html": "<html><body>HOME</body></html>",
  "404.html": "<html><body>NOT FOUND PAGE</body></html>",
  "about/index.html": "<html><body>ABOUT</body></html>",
  "assets/index-abc123.js": "console.log('app')",
  "version.json": '{"v":1}',
  "sw.js": "self.addEventListener('fetch',()=>{})",
  "manifest.webmanifest": "{}",
  "favicon.png": "png",
};

interface Call { url: string; method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal | null; redirect?: RequestRedirect }
type Handler = (call: Call) => Response | Promise<Response>;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

interface SiteOptions {
  canonicalHost?: string;
  excludePaths?: string[];
  recipients?: string[];
  formConfigs?: Record<string, Record<string, unknown>>;
  liveScoresUrl?: string;
  appBackend?: AppBackendServerConfig | Record<string, never>;
  profilePage?: ProfilePageConfig | Record<string, never>;
  reminders?: ReminderPlan | Record<string, never>;
  staffHost?: string;
  scheduledBlog?: ScheduledBlogEntry[];
  files?: Record<string, string>;
  /** Files under the site's dist-scheduled/ (scheduled blog pages). */
  scheduledFiles?: Record<string, string>;
  env?: Record<string, string>;
  handler?: Handler;
}

interface Site {
  /** supertest agent against the bound port. */
  api: ReturnType<typeof request>;
  port: number;
  /** Every outbound call the server made through fetch. */
  calls: Call[];
  /** Replace the fake upstream. */
  setHandler: (handler: Handler) => void;
  /** Payloads handed to web-push's sendNotification. */
  pushed: { subscription: { endpoint: string }; payload: string; options: Record<string, unknown> }[];
}

const dirs: string[] = [];
const servers: http.Server[] = [];
let clockOffset = 0;

/** Fake web-push: the shipped file does `(await import("web-push")).default`. */
const FAKE_WEB_PUSH = "module.exports = { sendNotification: function () { return globalThis.__sdcWebPush.apply(null, arguments); } };\n";

async function startSite(options: SiteOptions = {}): Promise<Site> {
  const dir = mkdtempSync(join(tmpdir(), "express-runtime-"));
  dirs.push(dir);
  writeFileSync(join(dir, "package.json"), '{"type":"module"}');
  mkdirSync(join(dir, "node_modules", "web-push"), { recursive: true });
  writeFileSync(join(dir, "node_modules", "web-push", "package.json"), '{"name":"web-push","main":"index.js"}');
  writeFileSync(join(dir, "node_modules", "web-push", "index.js"), FAKE_WEB_PUSH);
  symlinkSync(join(REPO_ROOT, "node_modules", "express-4-export"), join(dir, "node_modules", "express"), "dir");
  for (const [name, content] of Object.entries({ ...DIST_FILES, [`${SLUG_LIKE_PAGE}/index.html`]: "<html><body>PAGE-WITH-ID-SLUG</body></html>", ...options.files })) {
    const file = join(dir, "dist", name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  for (const [name, content] of Object.entries(options.scheduledFiles ?? {})) {
    const file = join(dir, "dist-scheduled", name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  const serverFile = join(dir, "server.js");
  writeFileSync(
    serverFile,
    generateServerJs(
      options.canonicalHost ?? "",
      options.excludePaths ?? [],
      options.recipients ?? [],
      options.formConfigs ?? {},
      options.liveScoresUrl ?? "",
      options.appBackend ?? {},
      options.profilePage ?? {},
      options.reminders ?? {},
      options.staffHost ?? "",
      options.scheduledBlog ?? [],
    ),
  );

  const calls: Call[] = [];
  const pushed: Site["pushed"] = [];
  let handler: Handler = options.handler ?? (() => json({ error: "unexpected outbound call" }, 500));
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const call: Call = {
      url: input instanceof Request ? input.url : input.toString(),
      method: init?.method ?? "GET",
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === "string" ? init.body : undefined,
      signal: init?.signal,
      redirect: init?.redirect,
    };
    calls.push(call);
    return handler(call);
  }));
  (globalThis as { __sdcWebPush?: unknown }).__sdcWebPush = (subscription: { endpoint: string }, payload: string, opts: Record<string, unknown>) => {
    pushed.push({ subscription, payload, options: opts });
    return Promise.resolve({ statusCode: 201 });
  };
  vi.stubEnv("PORT", "0");
  // Per-IP limits trust X-Real-IP only where Railway's environment marker says we run
  // (see "client address" below); the sites under test stand in for a Railway deploy.
  vi.stubEnv("RAILWAY_ENVIRONMENT_ID", "test-environment");
  vi.stubEnv("RESEND_API_KEY", "");
  vi.stubEnv("CANONICAL_HOST", "");
  vi.stubEnv("CANONICAL_HOST_EXCLUDE", "");
  vi.stubEnv("STAFF_HOST", "");
  vi.stubEnv("APP_SUPABASE_SERVICE_KEY", "");
  vi.stubEnv("VAPID_PRIVATE_KEY", "");
  for (const [key, value] of Object.entries(options.env ?? {})) vi.stubEnv(key, value);

  const created: http.Server[] = [];
  const original = http.createServer.bind(http) as (...args: unknown[]) => http.Server;
  const spy = vi.spyOn(http, "createServer").mockImplementation(((...args: unknown[]) => {
    const server = original(...args);
    created.push(server);
    return server;
  }) as unknown as typeof http.createServer);
  // The template arms push-dispatch boot timers (10 s first pass + 60 s interval) that nothing clears.
  // Fake only those two timer functions while the module evaluates: the timers it creates are then
  // never scheduled for real, so they cannot fire during a LATER test and hit its stubbed fetch.
  vi.useFakeTimers({ toFake: ["setTimeout", "setInterval"] });
  try {
    await import(/* @vite-ignore */ serverFile);
  } finally {
    vi.useRealTimers();
    spy.mockRestore();
  }
  const server = created[0];
  if (!server) throw new Error("the template did not create an http server");
  servers.push(server);
  if (!server.listening) await new Promise<void>((resolve) => server.once("listening", () => { resolve(); }));
  const port = (server.address() as AddressInfo).port;
  return {
    api: request(`http://127.0.0.1:${port.toString()}`),
    port,
    calls,
    setHandler: (next) => { handler = next; },
    pushed,
  };
}

beforeEach(() => {
  clockOffset = 0;
  const base = Date.now.bind(Date);
  vi.spyOn(Date, "now").mockImplementation(() => base() + clockOffset);
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  delete (globalThis as { __sdcWebPush?: unknown }).__sdcWebPush;
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => { resolve(); }));
  }
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const text = (call: Call | undefined): string => call?.body ?? "";

// ── security headers + canonical host ─────────────────────────────────────────

describe("express-server runtime: headers on every response", () => {
  it("sets the security headers on pages, assets, API, 404s and redirects, and never a CSP", async () => {
    const site = await startSite({ canonicalHost: "www.example.com" });
    const responses = [
      await site.api.get("/").set("Host", "www.example.com"),
      await site.api.get("/assets/index-abc123.js").set("Host", "www.example.com"),
      await site.api.get("/api/health").set("Host", "www.example.com"),
      await site.api.get("/does-not-exist").set("Host", "www.example.com"),
      await site.api.get("/about").set("Host", "example.com"), // 301 to the canonical host
    ];
    expect(responses.map((r) => r.status)).toEqual([200, 200, 200, 404, 301]);
    for (const res of responses) {
      expect(res.headers["strict-transport-security"]).toBe("max-age=31536000; includeSubDomains");
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(res.headers["x-frame-options"]).toBe("SAMEORIGIN");
      expect(res.headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
      expect(res.headers["content-security-policy"]).toBeUndefined();
    }
  });

  it("never lets anything frame the organizer screen (/manage), other pages stay SAMEORIGIN", async () => {
    const site = await startSite();
    for (const url of ["/manage", "/manage/", "/MANAGE"]) {
      expect((await site.api.get(url)).headers["x-frame-options"], url).toBe("DENY");
    }
    for (const url of ["/", "/manager", "/manage-tickets", "/schedule"]) {
      expect((await site.api.get(url)).headers["x-frame-options"], url).toBe("SAMEORIGIN");
    }
  });

  it("does not advertise the framework (no X-Powered-By) on any response", async () => {
    const site = await startSite();
    for (const url of ["/", "/assets/index-abc123.js", "/api/health", "/does-not-exist"]) {
      const res = await site.api.get(url);
      expect(res.headers["x-powered-by"], url).toBeUndefined();
    }
  });

  it("answers /api/health", async () => {
    const site = await startSite();
    const res = await site.api.get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "ok" });
  });
});

describe("express-server runtime: canonical host redirect", () => {
  it("301s a GET/HEAD on another host to the canonical host keeping path and query", async () => {
    const site = await startSite({ canonicalHost: "www.example.com" });
    const get = await site.api.get("/about/?x=1").set("Host", "example.com");
    expect(get.status).toBe(301);
    expect(get.headers.location).toBe("https://www.example.com/about/?x=1");
    expect((await site.api.head("/").set("Host", "example.com")).status).toBe(301);
  });

  it("never redirects the canonical host, APIs, form POSTs, Railway hosts or when unset", async () => {
    const site = await startSite({ canonicalHost: "www.example.com" });
    expect((await site.api.get("/").set("Host", "www.example.com")).status).toBe(200);
    expect((await site.api.get("/api/health").set("Host", "example.com")).status).toBe(200);
    expect((await site.api.post("/api/v1/submit-form").set("Host", "example.com").send({})).status).toBe(404);
    expect((await site.api.get("/").set("Host", "site-production.up.railway.app")).status).toBe(200);
    const open = await startSite();
    expect((await open.api.get("/").set("Host", "anything.test")).status).toBe(200);
  });

  it("skips excluded paths (case-insensitive, trailing slash ignored) and honours the env overrides", async () => {
    const baked = await startSite({ canonicalHost: "www.example.com", excludePaths: ["/Landing"] });
    expect((await baked.api.get("/landing/").set("Host", "ads.example.org")).status).not.toBe(301);
    expect((await baked.api.get("/other").set("Host", "ads.example.org")).status).toBe(301);

    const overridden = await startSite({
      canonicalHost: "www.example.com",
      excludePaths: ["/landing"],
      env: { CANONICAL_HOST: "other.example.net", CANONICAL_HOST_EXCLUDE: "/promo, /x" },
    });
    const redirect = await overridden.api.get("/landing").set("Host", "ads.example.org");
    expect(redirect.status).toBe(301);
    expect(redirect.headers.location).toBe("https://other.example.net/landing");
    expect((await overridden.api.get("/promo").set("Host", "ads.example.org")).status).not.toBe(301);
  });
});

// ── staff app address ─────────────────────────────────────────────────────────

describe("express-server runtime: staff app address", () => {
  const files = {
    "manage/index.html": "<html><body>MANAGE</body></html>",
    "manage.webmanifest": "{}",
    "manage-icons/icon-192.png": "png",
  };
  const STAFF = "staff.fest.example";

  it("serves only the organizer screen on the staff host: every other page goes to /manage", async () => {
    const site = await startSite({ files, staffHost: STAFF, canonicalHost: "www.fest.example" });
    const home = await site.api.get("/?from=qr").set("Host", STAFF);
    expect(home.status).toBe(302);
    expect(home.headers.location).toBe("/manage?from=qr");
    for (const url of ["/about", "/blog/post", "/A7K2M9QX"]) {
      const res = await site.api.get(url).set("Host", STAFF);
      expect(res.status, url).toBe(302);
      expect(res.headers.location, url).toBe("/manage");
    }
    // The screen itself, files and APIs are answered as usual, and never sent to the canonical host.
    for (const url of ["/manage", "/manage/"]) {
      const res = await site.api.get(url).set("Host", STAFF);
      expect(res.status, url).toBe(200);
      expect(res.text, url).toContain("MANAGE");
    }
    for (const url of ["/manage.webmanifest", "/manage-icons/icon-192.png", "/assets/index-abc123.js", "/sw.js", "/version.json", "/favicon.png"]) {
      expect((await site.api.get(url).set("Host", STAFF)).status, url).toBe(200);
    }
    expect((await site.api.get("/api/health").set("Host", STAFF)).status).toBe(200);
    expect((await site.api.post("/api/v1/submit-form").set("Host", STAFF).send({})).status).toBe(404);
    // The host is matched without regard to case.
    expect((await site.api.get("/").set("Host", "Staff.Fest.Example")).headers.location).toBe("/manage");
  });

  it("sends /manage on any other host to the staff host and leaves the other pages alone", async () => {
    const site = await startSite({ files, staffHost: STAFF });
    for (const url of ["/manage", "/MANAGE/", "/manage?lang=es"]) {
      const res = await site.api.get(url).set("Host", "fest-production.up.railway.app");
      expect(res.status, url).toBe(302);
      expect(res.headers.location, url).toBe(`https://${STAFF}/manage${url.includes("?") ? "?lang=es" : ""}`);
    }
    expect((await site.api.get("/").set("Host", "fest-production.up.railway.app")).text).toContain("HOME");
    expect((await site.api.get("/about/").set("Host", "fest-production.up.railway.app")).text).toContain("ABOUT");
    expect((await site.api.get("/manage-icons/icon-192.png").set("Host", "fest-production.up.railway.app")).status).toBe(200);
  });

  it("changes nothing when unset, and STAFF_HOST overrides the baked host", async () => {
    const plain = await startSite({ files });
    expect((await plain.api.get("/manage").set("Host", STAFF)).text).toContain("MANAGE");
    expect((await plain.api.get("/").set("Host", STAFF)).text).toContain("HOME");

    const overridden = await startSite({ files, staffHost: STAFF, env: { STAFF_HOST: "door.fest.example" } });
    expect((await overridden.api.get("/").set("Host", "door.fest.example")).headers.location).toBe("/manage");
    expect((await overridden.api.get("/").set("Host", STAFF)).text).toContain("HOME");
    expect((await overridden.api.get("/manage").set("Host", STAFF)).headers.location).toBe("https://door.fest.example/manage");
  });
});

// ── cache headers + static serving ────────────────────────────────────────────

describe("express-server runtime: cache headers and static serving", () => {
  it("never caches version.json, sw.js, the manifest or HTML (the installed app must see a new publish)", async () => {
    const site = await startSite();
    for (const url of ["/version.json", "/sw.js", "/manifest.webmanifest", "/", "/index.html", "/about/", "/404.html"]) {
      const res = await site.api.get(url);
      expect(res.status, url).toBe(200);
      expect(res.headers["cache-control"], url).toBe("no-cache");
    }
    expect((await site.api.get("/version.json")).text).toBe('{"v":1}');
  });

  it("caches content-hashed assets for a year, immutable; other files are not marked immutable", async () => {
    const site = await startSite();
    const asset = await site.api.get("/assets/index-abc123.js");
    expect(asset.status).toBe(200);
    expect(asset.headers["cache-control"]).toBe("public, max-age=31536000, immutable");
    const other = await site.api.get("/favicon.png");
    expect(other.status).toBe(200);
    expect(other.headers["cache-control"] ?? "").not.toContain("immutable");
  });

  it("serves a prerendered route directly and a hard 404 (dist/404.html, no-cache) for unknown paths", async () => {
    const site = await startSite();
    expect((await site.api.get("/about")).headers.location).toBe("/about/");
    const unknown = await site.api.get("/nope/deeper");
    expect(unknown.status).toBe(404);
    expect(unknown.text).toContain("NOT FOUND PAGE");
    expect(unknown.headers["cache-control"]).toBe("no-cache");
    expect(unknown.text).not.toContain("HOME");
  });

  it("falls back to a plain 404 when dist has no 404.html", async () => {
    const site = await startSite();
    rmSync(join(dirs[dirs.length - 1] ?? "", "dist", "404.html"));
    const res = await site.api.get("/nope");
    expect(res.status).toBe(404);
    expect(res.text).toBe("Not found");
  });

  it("does not let a request escape dist", async () => {
    const site = await startSite();
    const res = await site.api.get("/..%2f..%2fserver.js");
    expect(res.status).toBe(404);
    expect(res.text).not.toContain("express");
  });

  it("answers /manage with an absolute link-preview image (link previews run no script)", async () => {
    const head = '<meta property="og:image" content="/manage-icons/icon-512.png" /><meta name="twitter:image" content="/manage-icons/icon-512.png" /><meta property="og:url" content="https://x.test/a" />';
    const files = { "manage/index.html": `<html><head>${head}</head><body>MANAGE</body></html>` };
    const site = await startSite({ files });
    for (const url of ["/manage", "/manage/"]) {
      const res = await site.api.get(url).set("Host", "fest.example");
      expect(res.status, url).toBe(200);
      expect(res.headers["cache-control"], url).toBe("no-cache");
      expect(res.headers["x-frame-options"], url).toBe("DENY");
      expect(res.text).toContain('<meta property="og:image" content="https://fest.example/manage-icons/icon-512.png" />');
      expect(res.text).toContain('<meta name="twitter:image" content="https://fest.example/manage-icons/icon-512.png" />');
      expect(res.text).toContain('content="https://x.test/a"');
    }
    // A host that is not a plain host name never lands in the page.
    expect((await site.api.get("/manage").set("Host", 'evil"><script>')).text).toContain('content="/manage-icons/icon-512.png"');
    // The canonical host wins over the request's.
    const canonical = await startSite({ files, canonicalHost: "app.fest.example" });
    expect((await canonical.api.get("/manage").set("Host", "app.fest.example")).text).toContain('content="https://app.fest.example/manage-icons/icon-512.png"');
    // Without the organizer screen, /manage is an unknown path as before.
    const plain = await startSite();
    expect((await plain.api.get("/manage")).status).toBe(404);
  });
});

// ── form submission ───────────────────────────────────────────────────────────

describe("express-server runtime: /api/v1/submit-form", () => {
  const formConfigs = {
    s1: {
      notificationEmail: "Owner@Example.com",
      emailSubject: "New message",
      formTitle: "Contact <us>",
      pageTitle: "Home",
      fields: [{ id: "name", label: "Name <b>", required: true }, { id: "note", label: "Note", required: false }],
    },
    s2: { notificationEmail: "evil@attacker.test", formTitle: "Other", fields: [{ id: "name", label: "Name", required: false }] },
    s3: { notificationEmail: "", formTitle: "Nowhere", fields: [{ id: "name", label: "Name", required: false }] },
  };

  it("emails only the baked recipient, with every user-controlled value HTML-escaped", async () => {
    const site = await startSite({
      recipients: ["owner@example.com"],
      formConfigs,
      env: { RESEND_API_KEY: "re_test", RESEND_FROM_EMAIL: "from@fest.test" },
      handler: () => json({ id: "m1" }),
    });
    const res = await site.api.post("/api/v1/submit-form").send({ sectionId: "s1", formData: { name: "<script>alert(1)</script>", note: "hi" } });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
    expect(site.calls).toHaveLength(1);
    const call = site.calls[0];
    expect(call?.url).toBe("https://api.resend.com/emails");
    expect(call?.headers.Authorization).toBe("Bearer re_test");
    const mail = JSON.parse(text(call)) as { to: string; from: string; subject: string; html: string };
    expect(mail.to).toBe("owner@example.com");
    expect(mail.from).toBe("from@fest.test");
    expect(mail.subject).toBe("New message");
    expect(mail.html).toContain("Name &lt;b&gt;");
    expect(mail.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(mail.html).toContain("Contact &lt;us&gt;");
    expect(mail.html).not.toContain("<script>");
  });

  it("refuses a recipient outside the allowlist (403), unknown sections (404) and a __proto__ section", async () => {
    const site = await startSite({ recipients: ["owner@example.com"], formConfigs, env: { RESEND_API_KEY: "re_test" } });
    const evil = await site.api.post("/api/v1/submit-form").send({ sectionId: "s2", formData: { name: "x" } });
    expect(evil.status).toBe(403);
    expect(evil.body).toEqual({ error: "Recipient not allowed" });
    expect((await site.api.post("/api/v1/submit-form").send({ sectionId: "zzz", formData: {} })).status).toBe(404);
    expect((await site.api.post("/api/v1/submit-form").send({ sectionId: "__proto__", formData: {} })).status).toBe(404);
    expect(site.calls).toHaveLength(0);
  });

  it("validates the body (400) and succeeds without sending when no recipient is configured", async () => {
    const site = await startSite({ recipients: ["owner@example.com"], formConfigs, env: { RESEND_API_KEY: "re_test" } });
    const post = (body: unknown) => site.api.post("/api/v1/submit-form").send(body as object);
    expect((await post({ sectionId: "s1", formData: [] })).body).toEqual({ error: "Invalid form data" });
    expect((await post({ sectionId: "s1", formData: { name: "" } })).body).toEqual({ error: "Invalid form values" });
    expect((await post({ sectionId: "s1", formData: { name: "x", unknownField: "y" } })).status).toBe(400);
    expect((await post({ sectionId: "s3", formData: { name: "x" } })).body).toEqual({ success: true });
    const none = await startSite({ formConfigs, env: { RESEND_API_KEY: "re_test" } });
    expect((await none.api.post("/api/v1/submit-form").send({ sectionId: "s1", formData: { name: "x" } })).body).toEqual({ success: true });
    expect(none.calls).toHaveLength(0);
  });

  it("answers 503 without a Resend key and 500 when Resend refuses", async () => {
    const site = await startSite({ recipients: ["owner@example.com"], formConfigs });
    expect((await site.api.post("/api/v1/submit-form").send({ sectionId: "s1", formData: { name: "x" } })).status).toBe(503);
    const failing = await startSite({ recipients: ["owner@example.com"], formConfigs, env: { RESEND_API_KEY: "re_test" }, handler: () => new Response("nope", { status: 422 }) });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await failing.api.post("/api/v1/submit-form").send({ sectionId: "s1", formData: { name: "x" } })).status).toBe(500);
  });

  it("reads at most 4 KiB of a Resend error body and cancels the rest", async () => {
    let pulled = 0;
    const cancel = vi.fn();
    const failing = await startSite({
      recipients: ["owner@example.com"],
      formConfigs,
      env: { RESEND_API_KEY: "re_test" },
      handler: () => new Response(new ReadableStream<Uint8Array>({
        pull(controller) {
          pulled += 1;
          if (pulled > 1000) { controller.close(); return; }
          controller.enqueue(new Uint8Array(1024).fill(0x78));
        },
        cancel,
      }), { status: 500 }),
    });
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await failing.api.post("/api/v1/submit-form").send({ sectionId: "s1", formData: { name: "x" } })).status).toBe(500);
    expect(pulled).toBeLessThan(10);
    expect(cancel).toHaveBeenCalledOnce();
    expect(logged).toHaveBeenCalledWith("Resend API error:", "(error body over 4 KiB)");
  });

  it("rate-limits per client IP (5 per window), bucketing by Railway's X-Real-IP", async () => {
    const site = await startSite({ recipients: ["owner@example.com"], formConfigs, env: { RESEND_API_KEY: "re_test" }, handler: () => json({}) });
    const send = (ip: string) => site.api.post("/api/v1/submit-form").set("X-Real-IP", ip).send({ sectionId: "s1", formData: { name: "x" } });
    for (let i = 0; i < 5; i += 1) expect((await send("203.0.113.9")).status).toBe(200);
    const blocked = await send("203.0.113.9");
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ error: "Too many form submissions" });
    expect((await send("203.0.113.10")).status).toBe(200);
    // X-Forwarded-For is never consulted, so a forged chain cannot dodge or move a bucket
    const forged = await site.api.post("/api/v1/submit-form").set("X-Real-IP", "203.0.113.9").set("X-Forwarded-For", "198.51.100.1, 203.0.113.99")
      .send({ sectionId: "s1", formData: { name: "x" } });
    expect(forged.status).toBe(429);
    // the window expires
    clockOffset = 15 * 60 * 1000 + 1;
    expect((await send("203.0.113.9")).status).toBe(200);
  });
});

// ── request bodies ───────────────────────────────────────────────────────────
// server.js has no global body parser: only POST /api/v1/submit-form reads a body,
// through a small JSON parser mounted AFTER its per-IP limiter.

describe("express-server runtime: request bodies", () => {
  const formConfigs = {
    s1: { notificationEmail: "owner@example.com", formTitle: "Contact", fields: [{ id: "name", label: "Name", required: true }, { id: "message", label: "Message", required: false }] },
  };
  const FORM_BODY_LIMIT_BYTES = 64 * 1024;
  const malformed = (bytes: number): string => `{"x":"${"a".repeat(bytes)}`; // never closes: invalid JSON
  const postRaw = (site: Site, url: string, body: string, ip: string) =>
    site.api.post(url).set("Content-Type", "application/json").set("X-Real-IP", ip).send(body);

  it("never reads a body outside the form route: a large malformed JSON POST anywhere else is a plain 404", async () => {
    const site = await startSite({ recipients: ["owner@example.com"], formConfigs });
    // 1 MB of invalid JSON: a global parser answered 400 (parse failure) here.
    for (const url of ["/anything", "/api/health", "/api/v1/unknown"]) {
      const res = await postRaw(site, url, malformed(1024 * 1024), "203.0.113.40");
      expect(res.status, url).toBe(404);
      expect(res.text, url).not.toMatch(/SyntaxError|too large/i);
    }
    // Over the old 10 MB global limit: a global parser answered 413 here.
    expect((await postRaw(site, "/anything", malformed(11 * 1024 * 1024), "203.0.113.40")).status).toBe(404);
    expect(site.calls).toHaveLength(0);
  });

  it("caps the form body at 64 kB (413, as JSON) and answers malformed JSON with a JSON 400", async () => {
    const site = await startSite({ recipients: ["owner@example.com"], formConfigs, env: { RESEND_API_KEY: "re_test" }, handler: () => json({ id: "m1" }) });
    const tooLarge = await site.api.post("/api/v1/submit-form").set("X-Real-IP", "203.0.113.41")
      .send({ sectionId: "s1", formData: { name: "x", message: "m".repeat(FORM_BODY_LIMIT_BYTES) } });
    expect(tooLarge.status).toBe(413);
    expect(tooLarge.body).toEqual({ error: "Form submission too large" });
    const bad = await postRaw(site, "/api/v1/submit-form", "{not json", "203.0.113.42");
    expect(bad.status).toBe(400);
    expect(bad.body).toEqual({ error: "Invalid request body" });
    expect(site.calls).toHaveLength(0);
    // A real submission with a long message (well under the cap) still goes out.
    const ok = await site.api.post("/api/v1/submit-form").set("X-Real-IP", "203.0.113.43")
      .send({ sectionId: "s1", formData: { name: "Ana", message: "m".repeat(10_000) } });
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ success: true });
    expect(site.calls).toHaveLength(1);
  });

  it("rejects a client over its form budget BEFORE parsing its body (429, not 400/413)", async () => {
    const site = await startSite({ recipients: ["owner@example.com"], formConfigs, env: { RESEND_API_KEY: "re_test" }, handler: () => json({}) });
    for (let i = 0; i < 5; i += 1) {
      expect((await site.api.post("/api/v1/submit-form").set("X-Real-IP", "203.0.113.44").send({ sectionId: "s1", formData: { name: "x" } })).status).toBe(200);
    }
    const malformedBody = await postRaw(site, "/api/v1/submit-form", "{not json", "203.0.113.44");
    expect(malformedBody.status).toBe(429);
    expect(malformedBody.body).toEqual({ error: "Too many form submissions" });
    expect((await postRaw(site, "/api/v1/submit-form", malformed(FORM_BODY_LIMIT_BYTES * 2), "203.0.113.44")).status).toBe(429);
  });

  it("the organizer push endpoints read no body: any payload (even malformed) still dispatches and prunes", async () => {
    const organizer: Handler = ({ url, method }) => {
      if (url.endsWith("/rest/v1/rpc/is_app_organizer")) return json(true);
      if (url.includes("/rest/v1/announcements?select=")) return json([]);
      if (url.includes("/rest/v1/push_subscriptions?failed_count=gte.2") && method === "DELETE") return json([]);
      if (url.includes("/rest/v1/push_subscriptions?select=id") && method === "GET") return json([], 200, { "content-range": "*/0" });
      return json({}, 500);
    };
    const site = await startSite({ appBackend: BACKEND, env: { ...SECRETS }, handler: organizer });
    const dispatch = await postRaw(site, "/api/v1/announcements/dispatch", malformed(1024), "203.0.113.45").set("Authorization", "Bearer organizer");
    expect(dispatch.status).toBe(200);
    expect(dispatch.body).toMatchObject({ ok: true });
    const prune = await postRaw(site, "/api/v1/push/prune", malformed(1024), "203.0.113.45").set("Authorization", "Bearer organizer");
    expect(prune.status).toBe(200);
    expect(prune.body).toMatchObject({ ok: true });
  });
});

// ── /api/live-scores ──────────────────────────────────────────────────────────

describe("express-server runtime: /api/live-scores", () => {
  const SCORES = "https://media.example.com/pages/p1/live/scores.json";

  it("is a 404 (and never fetches) when the site has no live scores URL", async () => {
    const site = await startSite();
    const res = await site.api.get("/api/live-scores");
    expect(res.status).toBe(404);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(site.calls).toHaveLength(0);
  });

  it("proxies the JSON, memoises it for 5 s (one upstream fetch) and re-fetches with a new bucket after", async () => {
    clockOffset = 0;
    const site = await startSite({ liveScoresUrl: SCORES, handler: () => json({ teams: [{ name: "A", points: 3 }] }) });
    const first = await site.api.get("/api/live-scores");
    expect(first.status).toBe(200);
    expect(first.headers["content-type"]).toContain("application/json");
    expect(first.headers["cache-control"]).toBe("no-store");
    expect(first.body).toEqual({ teams: [{ name: "A", points: 3 }] });
    await Promise.all([site.api.get("/api/live-scores"), site.api.get("/api/live-scores")]);
    expect(site.calls).toHaveLength(1);
    expect(site.calls[0]?.url).toMatch(/^https:\/\/media\.example\.com\/pages\/p1\/live\/scores\.json\?b=\d+$/);

    site.setHandler(() => json({ teams: [{ name: "A", points: 9 }] }));
    clockOffset = 11000;
    const later = await site.api.get("/api/live-scores");
    expect(later.body).toEqual({ teams: [{ name: "A", points: 9 }] });
    expect(site.calls).toHaveLength(2);
    expect(site.calls[1]?.url).not.toBe(site.calls[0]?.url); // the ?b= bucket moved on
  });

  it("answers 204 while nothing is published (upstream 404) and again when it is unpublished", async () => {
    const site = await startSite({ liveScoresUrl: SCORES, handler: () => new Response("", { status: 404 }) });
    expect((await site.api.get("/api/live-scores")).status).toBe(204);
    site.setHandler(() => json({ teams: [] }));
    clockOffset = 6000;
    expect((await site.api.get("/api/live-scores")).status).toBe(200);
    site.setHandler(() => new Response("", { status: 404 }));
    clockOffset = 12000;
    expect((await site.api.get("/api/live-scores")).status).toBe(204);
  });

  it("cancels the body of a CDN error or 404 instead of leaving it unread", async () => {
    clockOffset = 0;
    const cancel = vi.fn();
    const streamed = (status: number) => () => new Response(new ReadableStream<Uint8Array>({
      pull(controller) { controller.enqueue(new Uint8Array(1024)); },
      cancel,
    }), { status });
    const site = await startSite({ liveScoresUrl: SCORES, handler: streamed(503) });
    expect((await site.api.get("/api/live-scores")).status).toBe(204);
    expect(cancel).toHaveBeenCalledOnce();
    site.setHandler(streamed(404));
    clockOffset = 6000;
    expect((await site.api.get("/api/live-scores")).status).toBe(204);
    expect(cancel).toHaveBeenCalledTimes(2);
  });

  it("keeps serving the last good copy when the upstream errors or is unreachable", async () => {
    const site = await startSite({ liveScoresUrl: SCORES, handler: () => json({ teams: [{ name: "A", points: 1 }] }) });
    expect((await site.api.get("/api/live-scores")).status).toBe(200);
    site.setHandler(() => new Response("boom", { status: 503 }));
    clockOffset = 6000;
    expect((await site.api.get("/api/live-scores")).body).toEqual({ teams: [{ name: "A", points: 1 }] });
    site.setHandler(() => Promise.reject(new TypeError("fetch failed")));
    clockOffset = 12000;
    expect((await site.api.get("/api/live-scores")).body).toEqual({ teams: [{ name: "A", points: 1 }] });
  });

  it("never follows a CDN redirect and never buffers or serves a body past 256 kB: the last good copy stays", async () => {
    clockOffset = 0;
    const site = await startSite({ liveScoresUrl: SCORES, handler: () => json({ v: 1, updatedAt: "2026-11-05T20:00:00Z", points: { red: 1 } }) });
    expect((await site.api.get("/api/live-scores")).body).toEqual({ v: 1, updatedAt: "2026-11-05T20:00:00Z", points: { red: 1 } });
    expect(site.calls[0]?.redirect).toBe("error");
    let pulled = 0;
    site.setHandler(() => new Response(new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        if (pulled > 1000) { controller.close(); return; }
        controller.enqueue(new Uint8Array(64 * 1024).fill(0x20));
      },
    }), { status: 200, headers: { "content-type": "application/json" } }));
    clockOffset = 6000;
    expect((await site.api.get("/api/live-scores")).body).toEqual({ v: 1, updatedAt: "2026-11-05T20:00:00Z", points: { red: 1 } });
    // Stopped reading a few chunks past the cap, not after the whole 64 MB.
    expect(pulled).toBeLessThan(10);
  });

  it("gives up on a silent upstream after its 4 s budget (aborted via the fetch signal) and answers 204 if never published", async () => {
    const site = await startSite({
      liveScoresUrl: SCORES,
      handler: (call) => new Promise<Response>((_resolve, reject) => {
        call.signal?.addEventListener("abort", () => { reject(call.signal?.reason as Error); });
      }),
    });
    const started = performance.now();
    const res = await site.api.get("/api/live-scores");
    const elapsed = performance.now() - started;
    expect(res.status).toBe(204);
    expect(site.calls[0]?.signal).toBeInstanceOf(AbortSignal);
    expect(elapsed).toBeGreaterThanOrEqual(3500);
    expect(elapsed).toBeLessThan(9000);
  }, 20000);

  describe("from the festival project (a valid app backend)", () => {
    const LIVE_BACKEND: AppBackendServerConfig = { ...BACKEND, notifications: false, liveScores: true };
    /**
     * A fake festival project serving live_scores + live_scores_meta to the anon key; `members`
     * answers team_member_points() (schema 34), else the function is missing (404, schema 33).
     */
    const project = (meta: unknown[], rows: unknown[], status = 200, members?: Record<string, unknown>) => (call: Call) => {
      if (call.url.includes("/rest/v1/live_scores_meta?")) return json(meta, status);
      if (call.url.includes("/rest/v1/live_scores?")) return json(rows, status);
      if (call.url.endsWith("/rest/v1/rpc/team_member_points")) return members ? json(members, status) : json({ code: "PGRST202" }, 404);
      return json({ error: "unexpected outbound call" }, 500);
    };

    it("answers the SAME JSON shape as the CDN path, read with the anon key only (never the service key), memoised for 5 s", async () => {
      clockOffset = 0;
      const site = await startSite({
        appBackend: LIVE_BACKEND,
        liveScoresUrl: "",
        env: { APP_SUPABASE_SERVICE_KEY: "sb_secret_service" },
        handler: project([{ updated_at: "2026-11-05T20:00:00.123456+00:00" }], [{ team_id: "red", points: 12 }, { team_id: "blue", points: "7.5" }, { team_id: "bad", points: "x" }]),
      });
      const res = await site.api.get("/api/live-scores");
      expect(res.status).toBe(200);
      expect(res.headers["cache-control"]).toBe("no-store");
      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.body).toEqual({ v: 1, updatedAt: "2026-11-05T20:00:00.123Z", points: { red: 12, blue: 7.5 } });
      await Promise.all([site.api.get("/api/live-scores"), site.api.get("/api/live-scores")]);
      // One read = the publish time, the points, the members' points, the publish time again (a seqlock), once.
      expect(site.calls.map((c) => c.url.replace(SUPABASE, ""))).toEqual([
        "/rest/v1/live_scores_meta?select=updated_at&id=eq.1",
        "/rest/v1/live_scores?select=team_id,points&order=team_id.asc&limit=1000",
        "/rest/v1/rpc/team_member_points",
        "/rest/v1/live_scores_meta?select=updated_at&id=eq.1",
      ]);
      for (const call of site.calls) {
        expect(call.headers.apikey).toBe("sb_publishable_anon");
        expect(JSON.stringify(call.headers)).not.toContain("sb_secret");
        expect(call.signal).toBeInstanceOf(AbortSignal);
      }
      clockOffset = 6000;
      await site.api.get("/api/live-scores");
      expect(site.calls).toHaveLength(8);
    });

    it("adds the members' points per team name (schema 34); any failure but a missing function keeps the last copy", async () => {
      clockOffset = 0;
      const META = [{ updated_at: "2026-11-05T20:00:00+00:00" }];
      const site = await startSite({
        appBackend: LIVE_BACKEND,
        handler: project(META, [{ team_id: "red", points: 12 }], 200, { eledancers: 30, spinvokers: "4", bad: "x" }),
      });
      const first = await site.api.get("/api/live-scores");
      expect(first.body).toEqual({ v: 1, updatedAt: "2026-11-05T20:00:00.000Z", points: { red: 12 }, members: { eledancers: 30, spinvokers: 4 } });

      // The members' read fails (not a missing function): never a copy without them.
      site.setHandler((call) => (call.url.endsWith("/rest/v1/rpc/team_member_points")
        ? json({ message: "boom" }, 500)
        : project([{ updated_at: "2026-11-05T20:05:00+00:00" }], [{ team_id: "red", points: 13 }])(call)));
      clockOffset = 6000;
      expect((await site.api.get("/api/live-scores")).body).toEqual(first.body);

      // A project before schema 34 (no such function): the scoreboard alone.
      site.setHandler(project([{ updated_at: "2026-11-05T20:05:00+00:00" }], [{ team_id: "red", points: 13 }]));
      clockOffset = 12000;
      expect((await site.api.get("/api/live-scores")).body).toEqual({ v: 1, updatedAt: "2026-11-05T20:05:00.000Z", points: { red: 13 } });
    });

    it("never pairs a new publish time with the points of the publish before it: a publish landing mid-read keeps the last copy until a clean read", async () => {
      clockOffset = 0;
      // A fake project whose tables change like publish_live_scores() (one commit). The meta
      // answer is a snapshot taken a moment AFTER its request arrives (a slow request); with
      // `publishAfterPoints` the publish commits right after the points were read, so the reads
      // (time, points, time again: sequential) see the old time, the old points and the NEW time.
      // Pairing a time with points from another publish is what phones would keep forever (they
      // refuse a later copy with the same time).
      let state = { at: "2026-11-05T20:00:00+00:00", rows: [{ team_id: "red", points: 1 }] };
      const next = { at: "2026-11-05T20:05:00+00:00", rows: [{ team_id: "red", points: 9 }] };
      let publishAfterPoints = false;
      const torn: Handler = async (call) => {
        if (call.url.endsWith("/rest/v1/rpc/team_member_points")) return json({ code: "PGRST202" }, 404);
        if (call.url.includes("/rest/v1/live_scores_meta?")) {
          await new Promise((resolve) => setTimeout(resolve, 30));
          return json([{ updated_at: state.at }]);
        }
        const answer = json(state.rows);
        if (publishAfterPoints) { publishAfterPoints = false; state = next; }
        return answer;
      };
      const site = await startSite({ appBackend: LIVE_BACKEND, handler: torn });
      const first = await site.api.get("/api/live-scores");
      expect(first.body).toEqual({ v: 1, updatedAt: "2026-11-05T20:00:00.000Z", points: { red: 1 } });

      // The publish lands between the points and the second time read: the times differ, so
      // the last good copy stays.
      publishAfterPoints = true;
      clockOffset = 6000;
      expect((await site.api.get("/api/live-scores")).body).toEqual(first.body);

      // The next refresh reads the new publish cleanly.
      clockOffset = 12000;
      expect((await site.api.get("/api/live-scores")).body).toEqual({ v: 1, updatedAt: "2026-11-05T20:05:00.000Z", points: { red: 9 } });
    });

    it("keeps the last copy when the publish commits between the first time read and the points, or the second time read is missing", async () => {
      clockOffset = 0;
      const OLD = "2026-11-05T20:00:00+00:00";
      const NEW = "2026-11-05T20:05:00+00:00";
      // Scripted answers, in read order: every meta read takes the next entry of `metas`.
      let metas: unknown[][] = [[{ updated_at: OLD }], [{ updated_at: OLD }]];
      let rows: unknown[] = [{ team_id: "red", points: 1 }];
      const scripted: Handler = (call) => {
        if (call.url.endsWith("/rest/v1/rpc/team_member_points")) return json({ code: "PGRST202" }, 404);
        if (call.url.includes("/rest/v1/live_scores_meta?")) return json(metas.shift() ?? []);
        return json(rows);
      };
      const site = await startSite({ appBackend: LIVE_BACKEND, handler: scripted });
      const first = await site.api.get("/api/live-scores");
      expect(first.body).toEqual({ v: 1, updatedAt: "2026-11-05T20:00:00.000Z", points: { red: 1 } });

      // meta(old) -> [publish commits] -> points(new) -> meta(new): unguarded, this would serve
      // the OLD time with the NEW points.
      metas = [[{ updated_at: OLD }], [{ updated_at: NEW }]];
      rows = [{ team_id: "red", points: 9 }];
      clockOffset = 6000;
      expect((await site.api.get("/api/live-scores")).body).toEqual(first.body);

      // meta(old) -> points -> meta missing (publish_live_scores deletes and re-inserts).
      metas = [[{ updated_at: OLD }], []];
      clockOffset = 12000;
      expect((await site.api.get("/api/live-scores")).body).toEqual(first.body);

      // A clean read serves the new publish.
      metas = [[{ updated_at: NEW }], [{ updated_at: NEW }]];
      clockOffset = 18000;
      expect((await site.api.get("/api/live-scores")).body).toEqual({ v: 1, updatedAt: "2026-11-05T20:05:00.000Z", points: { red: 9 } });
    });

    it("never buffers a festival project answer past 256 kB: the last good copy stays", async () => {
      clockOffset = 0;
      const site = await startSite({ appBackend: LIVE_BACKEND, handler: project([{ updated_at: "2026-11-05T20:00:00+00:00" }], [{ team_id: "red", points: 1 }]) });
      const first = await site.api.get("/api/live-scores");
      expect(first.body).toEqual({ v: 1, updatedAt: "2026-11-05T20:00:00.000Z", points: { red: 1 } });
      let pulled = 0;
      const cancel = vi.fn();
      site.setHandler((call) => (call.url.includes("/rest/v1/live_scores?")
        ? new Response(new ReadableStream<Uint8Array>({
          pull(controller) {
            pulled += 1;
            if (pulled > 1000) { controller.close(); return; }
            controller.enqueue(new Uint8Array(64 * 1024).fill(0x20));
          },
          cancel,
        }), { status: 200, headers: { "content-type": "application/json" } })
        : json([{ updated_at: "2026-11-05T20:05:00+00:00" }])));
      clockOffset = 6000;
      expect((await site.api.get("/api/live-scores")).body).toEqual(first.body);
      expect(pulled).toBeLessThan(10);
      // The upstream stream is cancelled, not left open until GC.
      expect(cancel).toHaveBeenCalledOnce();
    });

    it("204 until the first publish; keeps the last good copy when the project fails or a publish is half-way", async () => {
      clockOffset = 0;
      const site = await startSite({ appBackend: LIVE_BACKEND, handler: project([], []) });
      expect((await site.api.get("/api/live-scores")).status).toBe(204);
      site.setHandler(project([{ updated_at: "2026-11-05T20:00:00+00:00" }], [{ team_id: "red", points: 1 }]));
      clockOffset = 6000;
      const first = await site.api.get("/api/live-scores");
      expect(first.body).toEqual({ v: 1, updatedAt: "2026-11-05T20:00:00.000Z", points: { red: 1 } });
      // A schema-12 project gets the editor's separate requests, which delete and re-insert the meta row: no time for a moment.
      site.setHandler(project([], [{ team_id: "red", points: 2 }]));
      clockOffset = 12000;
      expect((await site.api.get("/api/live-scores")).body).toEqual(first.body);
      site.setHandler(project([], [], 503));
      clockOffset = 18000;
      expect((await site.api.get("/api/live-scores")).body).toEqual(first.body);
      site.setHandler(() => Promise.reject(new TypeError("fetch failed")));
      clockOffset = 24000;
      expect((await site.api.get("/api/live-scores")).body).toEqual(first.body);
    });

    it("never touches the CDN URL when the backend is the source; a backend without Teams & scores keeps the CDN path", async () => {
      const onBackend = await startSite({ appBackend: LIVE_BACKEND, liveScoresUrl: SCORES, handler: project([], []) });
      await onBackend.api.get("/api/live-scores");
      expect(onBackend.calls.some((c) => c.url.startsWith("https://media.example.com"))).toBe(false);

      const cdn = await startSite({ appBackend: { ...LIVE_BACKEND, liveScores: false }, liveScoresUrl: SCORES, handler: () => json({ v: 1, updatedAt: "2026-11-05T20:00:00Z", points: { red: 3 } }) });
      expect((await cdn.api.get("/api/live-scores")).body).toEqual({ v: 1, updatedAt: "2026-11-05T20:00:00Z", points: { red: 3 } });
      expect(cdn.calls[0]?.url).toMatch(/^https:\/\/media\.example\.com\//);

      const off = await startSite({ appBackend: { ...LIVE_BACKEND, liveScores: false } });
      expect((await off.api.get("/api/live-scores")).status).toBe(404);
      expect(off.calls).toHaveLength(0);
    });
  });
});

// ── app-backend health ────────────────────────────────────────────────────────

describe("express-server runtime: /api/v1/app-backend/health", () => {
  it("reports an unconfigured backend with the checklist shape, open CORS and no-store", async () => {
    const site = await startSite();
    const res = await site.api.get("/api/v1/app-backend/health");
    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBe("*");
    expect(res.headers["cache-control"]).toBe("no-store");
    const body = res.body as { configured: boolean; items: { id: string; status: string; code: string }[]; checkedAt: string };
    expect(body.configured).toBe(false);
    expect(body.items[0]).toMatchObject({ id: "config", status: "fail", code: "not_configured" });
    expect(body.items.map((i) => i.id)).toEqual(["config", "service_key", "anon_key", "anonymous_sign_ins", "email_sign_in", "email_confirm", "schema", "rls", "push_keys"]);
    expect(site.calls).toHaveLength(0);
  });

  it("runs the full checklist against the festival project, memoises it 30 s and never leaks a secret", async () => {
    const site = await startSite({
      appBackend: BACKEND,
      env: { ...SECRETS },
      handler: ({ url }) => {
        if (url.includes("/auth/v1/admin/users")) return json({ users: [] });
        if (url.includes("/auth/v1/settings")) return json({ external: { anonymous_users: true, email: true }, mailer_autoconfirm: false });
        if (url.includes("/rest/v1/app_schema_version")) return json([{ version: EXPECTED_APP_SCHEMA_VERSION }]);
        if (url.includes("/rest/v1/rpc/app_rls_status")) return json([{ table_name: "t1", rls_enabled: true }]);
        return json({}, 500);
      },
    });
    const res = await site.api.get("/api/v1/app-backend/health");
    const body = res.body as { configured: boolean; items: { id: string; status: string }[]; checkedAt: string };
    expect(body.configured).toBe(true);
    expect(body.items.map((i) => [i.id, i.status])).toEqual([
      ["config", "ok"], ["service_key", "ok"], ["anon_key", "ok"], ["anonymous_sign_ins", "ok"],
      ["email_sign_in", "ok"], ["email_confirm", "ok"], ["schema", "ok"], ["rls", "ok"], ["push_keys", "ok"],
    ]);
    expect(res.text).not.toContain(SECRETS.APP_SUPABASE_SERVICE_KEY);
    expect(res.text).not.toContain(VAPID_PRIVATE);
    const callsAfterFirst = site.calls.length;
    const again = await site.api.get("/api/v1/app-backend/health");
    expect((again.body as { checkedAt: string }).checkedAt).toBe(body.checkedAt);
    expect(site.calls).toHaveLength(callsAfterFirst);
    clockOffset = 31000;
    await site.api.get("/api/v1/app-backend/health");
    expect(site.calls.length).toBeGreaterThan(callsAfterFirst);
  });

  it("fails the checklist while the festival project has Confirm email off (mailer_autoconfirm)", async () => {
    const site = await startSite({
      appBackend: BACKEND,
      env: { ...SECRETS },
      handler: ({ url }) => {
        if (url.includes("/auth/v1/admin/users")) return json({ users: [] });
        if (url.includes("/auth/v1/settings")) return json({ external: { anonymous_users: true, email: true }, mailer_autoconfirm: true });
        if (url.includes("/rest/v1/app_schema_version")) return json([{ version: EXPECTED_APP_SCHEMA_VERSION }]);
        if (url.includes("/rest/v1/rpc/app_rls_status")) return json([{ table_name: "t1", rls_enabled: true }]);
        return json({}, 500);
      },
    });
    const res = await site.api.get("/api/v1/app-backend/health");
    const body = res.body as { items: { id: string; status: string; code: string; message: string }[] };
    expect(body.items.filter((i) => i.status !== "ok").map((i) => [i.id, i.code])).toEqual([["email_confirm", "autoconfirm"]]);
    expect(body.items.find((i) => i.id === "email_confirm")?.message).toMatch(/Turn on Confirm email/);
  });

  it("rate-limits per IP (30 per window)", async () => {
    const site = await startSite();
    const get = () => site.api.get("/api/v1/app-backend/health").set("X-Real-IP", "203.0.113.7");
    for (let i = 0; i < 30; i += 1) expect((await get()).status).toBe(200);
    const blocked = await get();
    expect(blocked.status).toBe(429);
    expect(blocked.headers["access-control-allow-origin"]).toBe("*");
    expect((await site.api.get("/api/v1/app-backend/health").set("X-Real-IP", "203.0.113.8")).status).toBe(200);
  });
});

// ── /:wristbandId ─────────────────────────────────────────────────────────────

describe("express-server runtime: /:wristbandId", () => {
  const profileRow = {
    name: "Ana <img src=x onerror=alert(1)>",
    photo_url: "https://cdn.example.com/a.jpg",
    bio: "Loves <b>bachata</b> & more",
    instagram: "ana.dance",
    website: "https://ana.example.com/path",
  };
  const profileHandler: Handler = ({ url, body }) => {
    // Schema 16's card: one object, or null for an unknown or private band.
    if (url === `${SUPABASE}/rest/v1/rpc/public_profile_card`) {
      return (JSON.parse(body ?? "{}") as { p_wristband_id: string }).p_wristband_id === ID_A ? json(profileRow) : json(null);
    }
    return json({}, 500);
  };
  const profileSite = (extra: SiteOptions = {}) => startSite({ appBackend: BACKEND, profilePage: PROFILE_PAGE, handler: profileHandler, ...extra });

  it("renders the escaped public profile with no-cache and noindex for a valid id", async () => {
    const site = await profileSite();
    const res = await site.api.get(`/${ID_A}`);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/html");
    expect(res.headers["cache-control"]).toBe("no-cache");
    expect(res.headers["x-robots-tag"]).toBe("noindex");
    expect(res.text).toContain('<meta name="robots" content="noindex" />');
    expect(res.text).toContain("<h1>Ana</h1>"); // first name only; the XSS payload in the rest is never shown (see below)
    expect(res.text).toContain("Loves &lt;b&gt;bachata&lt;/b&gt; &amp; more");
    expect(res.text).toContain('href="https://instagram.com/ana.dance"');
    expect(res.text).toContain("Fest &lt;App&gt;");
    expect(res.text).toContain('<html lang="es">');
    expect(res.text).not.toContain("<img src=x");
    expect(res.text).not.toContain("<script");
    const lookup = site.calls[0];
    expect(lookup?.headers.apikey).toBe(BACKEND.anonKey);
    expect(JSON.parse(text(lookup))).toEqual({ p_wristband_id: ID_A });
  });

  it("canonicalises what was typed or scanned (lowercase, spaces) before the lookup", async () => {
    const site = await profileSite();
    const res = await site.api.get(`/${ID_A.toLowerCase()}`);
    expect(res.status).toBe(200);
    expect(JSON.parse(text(site.calls[0]))).toEqual({ p_wristband_id: ID_A });
  });

  it("answers 404 (generic page) for an unknown or private id and 503 when the backend is down", async () => {
    const site = await profileSite();
    const none = await site.api.get(`/${ID_C}`);
    expect(none.status).toBe(404);
    expect(none.text).toContain("This wristband has no public profile.");
    expect(none.headers["x-robots-tag"]).toBe("noindex");
    site.setHandler(() => Promise.reject(new TypeError("fetch failed")));
    const down = await site.api.get(`/${ID_A}`);
    expect(down.status).toBe(503);
    expect(down.text).toContain("could not be loaded");
    expect(down.headers["cache-control"]).toBe("no-cache");
  });

  it("pages win over ids: a page whose slug looks like a wristband id is served, with no lookup", async () => {
    const site = await profileSite();
    const res = await site.api.get(`/${SLUG_LIKE_PAGE}/`);
    expect(res.status).toBe(200);
    expect(res.text).toContain("PAGE-WITH-ID-SLUG");
    expect(res.text).not.toContain("wristband");
    expect(site.calls).toHaveLength(0);
    // and without the trailing slash the static handler redirects to the page, still no lookup
    const bare = await site.api.get(`/${SLUG_LIKE_PAGE}`);
    expect(bare.status).toBe(301);
    expect(bare.headers.location).toBe(`/${SLUG_LIKE_PAGE}/`);
    expect(site.calls).toHaveLength(0);
  });

  it("falls through to the page routes for an invalid id (bad check character, wrong shape, page slugs)", async () => {
    const site = await profileSite();
    const badCheck = `${ID_A.slice(0, 7)}${ID_A.endsWith("2") ? "3" : "2"}`;
    for (const url of [`/${badCheck}`, "/about", "/favicon.png", "/ABC", "/version.json"]) {
      const res = await site.api.get(url);
      expect((res.text as string | undefined) ?? "", url).not.toContain("wristband");
      expect(res.headers["x-robots-tag"], url).toBeUndefined();
    }
    expect((await site.api.get(`/${badCheck}`)).status).toBe(404);
    expect(site.calls).toHaveLength(0);
  });

  it("falls through when the backend or the profile page look is not configured", async () => {
    for (const extra of [{ appBackend: {} }, { profilePage: {} }, { appBackend: { url: SUPABASE, anonKey: "" } as unknown as AppBackendServerConfig }]) {
      const site = await profileSite(extra);
      const res = await site.api.get(`/${ID_A}`);
      expect(res.status).toBe(404);
      expect(res.text).toContain("NOT FOUND PAGE");
      expect(res.headers["x-robots-tag"]).toBeUndefined();
      expect(site.calls).toHaveLength(0);
    }
  });

  it("rate-limits the lookup per IP (120 per window) and the window expires", async () => {
    const site = await profileSite();
    const get = (ip: string) => site.api.get(`/${ID_A}`).set("X-Real-IP", ip);
    for (let i = 0; i < 120; i += 1) expect((await get("203.0.113.5")).status).toBe(200);
    const blocked = await get("203.0.113.5");
    expect(blocked.status).toBe(429);
    expect(blocked.text).toBe("Too many requests");
    expect(blocked.headers["cache-control"]).toBe("no-cache");
    expect(blocked.headers["x-robots-tag"]).toBe("noindex");
    expect(site.calls).toHaveLength(120);
    expect((await get("203.0.113.6")).status).toBe(200);
    clockOffset = 10 * 60 * 1000 + 1;
    expect((await get("203.0.113.5")).status).toBe(200);
  });

  it("bounds the limiter's memory without locking anyone out: past 10k tracked IPs the OLDEST entry is evicted and a NEW visitor is served", async () => {
    const site = await profileSite();
    const ip = (n: number): string => ["10", ((n >> 16) & 255).toString(), ((n >> 8) & 255).toString(), (n & 255).toString()].join(".");
    const agent = new http.Agent({ keepAlive: true, maxSockets: 32 });
    const hit = (n: number) => new Promise<number>((resolve, reject) => {
      http.get({ host: "127.0.0.1", port: site.port, path: `/${ID_A}`, agent, headers: { "x-real-ip": ip(n) } }, (res) => {
        res.resume();
        res.on("end", () => { resolve(res.statusCode ?? 0); });
      }).on("error", reject);
    });
    const statuses: number[] = [];
    for (let start = 0; start <= 10000; start += 250) {
      const batch = await Promise.all(Array.from({ length: Math.min(250, 10001 - start) }, (_unused, i) => hit(start + i)));
      statuses.push(...batch);
    }
    expect(statuses).toHaveLength(10001);
    expect(statuses.every((s) => s === 200)).toBe(true);
    // 10001 distinct visitors, none refused: a brand-new IP is served too
    expect(await hit(20000)).toBe(200);
    expect(await hit(20001)).toBe(200);
    agent.destroy();
  }, 60000);
});

// ── push endpoints ────────────────────────────────────────────────────────────

describe("express-server runtime: organizer push endpoints", () => {
  const project = (): Handler => ({ url, method, headers }) => {
    if (url.endsWith("/rest/v1/rpc/is_app_organizer")) {
      if (headers.Authorization === "Bearer organizer") return json(true);
      if (headers.Authorization === "Bearer attendee") return json(false);
      return json({ message: "JWT expired" }, 401);
    }
    if (url.includes("/rest/v1/announcements?select=")) {
      return json([{ id: "a1", title: "Doors open", body: "Now", url: "/", publish_at: "2026-11-27T17:00:00Z" }]);
    }
    if (url.includes("/rest/v1/announcements?id=eq.a1") && method === "PATCH") return json([{ id: "a1" }]);
    if (url.includes("/rest/v1/push_subscriptions?select=id,endpoint")) {
      return json([{ id: "s1", endpoint: "https://fcm.googleapis.com/fcm/send/ok", p256dh: "p", auth: "a", failed_count: 0 }]);
    }
    if (url.endsWith("/rest/v1/announcement_deliveries")) return new Response(null, { status: 201 });
    if (url.includes("/rest/v1/push_subscriptions?failed_count=gte.2") && method === "DELETE") return json([{ id: "dead" }]);
    if (url.includes("/rest/v1/push_subscriptions?select=id") && method === "GET") return json([{ id: "s1" }], 206, { "content-range": "0-0/3" });
    return json({}, 500);
  };
  const pushSite = (extra: SiteOptions = {}) => startSite({ appBackend: BACKEND, env: { ...SECRETS }, handler: project(), ...extra });
  const dispatch = (site: Site, token?: string, ip = "203.0.113.20") => {
    const req = site.api.post("/api/v1/announcements/dispatch").set("X-Real-IP", ip).send({});
    return token === undefined ? req : req.set("Authorization", `Bearer ${token}`);
  };

  it("answers the browsers' preflight with exactly the intended CORS headers (open origin, no credentials)", async () => {
    const site = await pushSite();
    for (const url of ["/api/v1/announcements/dispatch", "/api/v1/push/prune"]) {
      const res = await site.api.options(url).set("Origin", "https://editor.example.org").set("Access-Control-Request-Method", "POST");
      expect(res.status, url).toBe(204);
      expect(res.headers["access-control-allow-origin"], url).toBe("*");
      expect(res.headers["access-control-allow-headers"], url).toBe("Authorization, Content-Type");
      expect(res.headers["access-control-allow-methods"], url).toBe("POST, OPTIONS");
      expect(res.headers["access-control-max-age"], url).toBe("600");
      expect(res.headers["access-control-allow-credentials"], url).toBeUndefined();
      expect(res.headers["cache-control"], url).toBe("no-store");
    }
    expect(site.calls).toHaveLength(0);
  });

  it("keeps the CORS headers on rejections so the editor can read the error", async () => {
    const site = await pushSite();
    const res = await dispatch(site);
    expect(res.status).toBe(401);
    expect(res.headers["access-control-allow-origin"]).toBe("*");
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("gates both routes on an organizer: no bearer 401 (no upstream call), bad bearer 401, attendee 403, backend down 503", async () => {
    const site = await pushSite();
    const none = await dispatch(site);
    expect(none.status).toBe(401);
    expect(site.calls).toHaveLength(0);
    expect((await dispatch(site, "garbage")).status).toBe(401);
    const attendee = await dispatch(site, "attendee");
    expect(attendee.status).toBe(403);
    expect(attendee.body).toEqual({ error: "Only organizers can do this." });
    const prune = await site.api.post("/api/v1/push/prune").set("X-Real-IP", "203.0.113.21").set("Authorization", "Bearer attendee");
    expect(prune.status).toBe(403);
    expect(site.pushed).toHaveLength(0);
    expect(site.calls.every((c) => !c.url.includes("announcements?") && !c.url.includes("push_subscriptions"))).toBe(true);
    site.setHandler(() => Promise.reject(new TypeError("fetch failed")));
    expect((await dispatch(site, "organizer")).status).toBe(503);
  });

  it("dispatches due announcements for a verified organizer (web-push called, delivery logged)", async () => {
    const site = await pushSite();
    const res = await dispatch(site, "organizer");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, results: [{ id: "a1", title: "Doors open", total: 1, sent: 1, failed: 0, removed: 0 }] });
    expect(site.pushed).toHaveLength(1);
    expect(site.pushed[0]?.subscription.endpoint).toBe("https://fcm.googleapis.com/fcm/send/ok");
    expect(JSON.parse(site.pushed[0]?.payload ?? "{}")).toMatchObject({ id: "a1", title: "Doors open" });
    expect(site.pushed[0]?.options).toMatchObject({ vapidDetails: { publicKey: VAPID_PUBLIC, privateKey: VAPID_PRIVATE } });
    const verify = site.calls.find((c) => c.url.endsWith("/rpc/is_app_organizer"));
    expect(verify?.headers.Authorization).toBe("Bearer organizer");
    expect(verify?.headers.apikey).toBe(BACKEND.anonKey);
    expect(site.calls.some((c) => c.url.endsWith("/announcement_deliveries"))).toBe(true);
  });

  it("prunes failing subscriptions for a verified organizer", async () => {
    const site = await pushSite();
    const res = await site.api.post("/api/v1/push/prune").set("X-Real-IP", "203.0.113.22").set("Authorization", "Bearer organizer").send({});
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, removed: 1, remaining: 3 });
  });

  it("is a 404 when the Notifications plugin is off or the push secrets are missing", async () => {
    const off = await pushSite({ appBackend: { ...BACKEND, notifications: false } });
    expect((await dispatch(off, "organizer")).status).toBe(404);
    const noSecret = await pushSite({ env: { APP_SUPABASE_SERVICE_KEY: "sb_secret_service" } });
    const res = await dispatch(noSecret, "organizer");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Notifications are not enabled on this site." });
    expect(noSecret.calls).toHaveLength(0);
    // the preflight still succeeds so the editor sees the 404, not a CORS failure
    expect((await noSecret.api.options("/api/v1/push/prune")).status).toBe(204);
  });

  it("rate-limits organizer attempts per IP (30 per window, a bucket of its own)", async () => {
    const site = await pushSite();
    for (let i = 0; i < 30; i += 1) expect((await dispatch(site, "attendee", "203.0.113.30")).status).toBe(403);
    const blocked = await dispatch(site, "attendee", "203.0.113.30");
    expect(blocked.status).toBe(429);
    expect(blocked.headers["access-control-allow-origin"]).toBe("*");
    expect((await dispatch(site, "attendee", "203.0.113.31")).status).toBe(403);
    // spent push budget leaves "Check setup" alone, and the other way round
    expect((await site.api.get("/api/v1/app-backend/health").set("X-Real-IP", "203.0.113.30")).status).not.toBe(429);
    for (let i = 0; i < 30; i += 1) await site.api.get("/api/v1/app-backend/health").set("X-Real-IP", "203.0.113.32");
    expect((await site.api.get("/api/v1/app-backend/health").set("X-Real-IP", "203.0.113.32")).status).toBe(429);
    expect((await dispatch(site, "attendee", "203.0.113.32")).status).toBe(403);
  });
});

// ── client address ────────────────────────────────────────────────
// Every per-IP limit keys on clientIp(): Railway's X-Real-IP (set by its edge) on Railway,
// the socket peer elsewhere; X-Forwarded-For is never consulted. IPv6 buckets by /64.

describe("express-server runtime: client address for per-IP limits", () => {
  const health = (site: Site, headers: Record<string, string>) => {
    const req = site.api.get("/api/v1/app-backend/health");
    for (const [name, value] of Object.entries(headers)) req.set(name, value);
    return req;
  };
  const exhaust = async (site: Site, headers: Record<string, string>) => {
    for (let i = 0; i < 30; i += 1) expect((await health(site, headers)).status).toBe(200);
    expect((await health(site, headers)).status).toBe(429);
  };

  it("buckets by X-Real-IP and ignores any X-Forwarded-For chain, forged or extra hops", async () => {
    const site = await startSite();
    // varying XFF hops in front of ONE visitor do not hand out fresh budgets...
    for (let i = 0; i < 30; i += 1) {
      expect((await health(site, { "X-Real-IP": "203.0.113.50", "X-Forwarded-For": `198.51.100.${i.toString()}, 10.0.0.${i.toString()}` })).status).toBe(200);
    }
    expect((await health(site, { "X-Real-IP": "203.0.113.50", "X-Forwarded-For": "198.51.100.200" })).status).toBe(429);
    // ...and one shared XFF (a CDN/extra hop address) does not merge different visitors
    expect((await health(site, { "X-Real-IP": "203.0.113.51", "X-Forwarded-For": "198.51.100.0, 10.0.0.0" })).status).toBe(200);
  });

  it("falls back to the socket peer when X-Real-IP is not an IP address", async () => {
    const site = await startSite();
    await exhaust(site, { "X-Real-IP": "not-an-ip" });
    // a different garbage value is the same peer (127.0.0.1), not a fresh bucket
    expect((await health(site, { "X-Real-IP": "also-not-an-ip" })).status).toBe(429);
  });

  it("trusts no client header at all outside Railway: the socket peer is the visitor", async () => {
    const site = await startSite({ env: { RAILWAY_ENVIRONMENT_ID: "" } });
    await exhaust(site, { "X-Real-IP": "203.0.113.60", "X-Forwarded-For": "198.51.100.60" });
    expect((await health(site, { "X-Real-IP": "203.0.113.61", "X-Forwarded-For": "198.51.100.61" })).status).toBe(429);
  });

  it("buckets IPv6 visitors by their /64, IPv4 by the full address", async () => {
    const site = await startSite();
    for (let i = 0; i < 30; i += 1) {
      expect((await health(site, { "X-Real-IP": `2001:db8:abcd:12::${i.toString(16)}` })).status).toBe(200);
    }
    // another address of the same /64 (written differently) shares the exhausted bucket
    expect((await health(site, { "X-Real-IP": "2001:0db8:abcd:0012:ffff:ffff:ffff:ffff" })).status).toBe(429);
    // a neighbouring /64 and an unrelated IPv4 are untouched
    expect((await health(site, { "X-Real-IP": "2001:db8:abcd:13::1" })).status).toBe(200);
    expect((await health(site, { "X-Real-IP": "203.0.113.70" })).status).toBe(200);
    expect((await health(site, { "X-Real-IP": "203.0.113.71" })).status).toBe(200);
  });
});

describe("express-server runtime: scheduled blog posts", () => {
  const HOUR = 60 * 60 * 1000;
  const site = (at: number) => startSite({
    scheduledBlog: [{
      slug: "later",
      at,
      post: { slug: "later", title: "Later post", published: true, published_at: new Date(at).toISOString() },
      sitemap: "  <url>\n    <loc>https://fest.example/blog/later</loc>\n  </url>",
      llms: "- [Later post](https://fest.example/blog/later)",
    }],
    files: {
      "sitemap.xml": "<?xml version=\"1.0\"?>\n<urlset>\n  <url>\n    <loc>https://fest.example</loc>\n  </url>\n</urlset>\n",
      "llms.txt": "# Fest\n\n## Blog\n- [Blog](https://fest.example/blog)\n- [Old post](https://fest.example/blog/old)\n",
    },
    scheduledFiles: { "blog/later/index.html": "<html><body>LATER POST PAGE</body></html>" },
  });

  it("hides the post before its time (an uncacheable 404) and lists nothing", async () => {
    const { api } = await site(Date.now() + HOUR);
    const page = await api.get("/blog/later");
    expect(page.status).toBe(404);
    expect(page.headers["cache-control"]).toBe("no-store");
    expect(page.text).toContain("NOT FOUND PAGE");
    expect(page.text).not.toContain("LATER POST PAGE");
    const released = await api.get("/api/blog/released");
    expect(released.status).toBe(200);
    expect(released.body).toEqual([]);
    expect((await api.get("/sitemap.xml")).text).not.toContain("/blog/later");
    expect((await api.get("/llms.txt")).text).not.toContain("Later post");
    // dist-scheduled/ is never a static directory.
    expect((await api.get("/dist-scheduled/blog/later/index.html")).text).not.toContain("LATER POST PAGE");
  });

  it("serves it, lists it and adds it to sitemap.xml and llms.txt once its time has come", async () => {
    const { api } = await site(Date.now() + HOUR);
    clockOffset = HOUR + 1000;
    const page = await api.get("/blog/later/");
    expect(page.status).toBe(200);
    expect(page.headers["cache-control"]).toBe("no-cache");
    expect(page.text).toContain("LATER POST PAGE");
    const released = await api.get("/api/blog/released");
    expect(released.headers["cache-control"]).toBe("no-cache");
    expect(released.body).toEqual([expect.objectContaining({ slug: "later", title: "Later post" })]);
    const sitemap = await api.get("/sitemap.xml");
    expect(sitemap.headers["content-type"]).toContain("xml");
    expect(sitemap.text).toContain("<loc>https://fest.example/blog/later</loc>\n  </url>\n</urlset>");
    const llms = (await api.get("/llms.txt")).text;
    expect(llms).toBe(
      "# Fest\n\n## Blog\n- [Blog](https://fest.example/blog)\n- [Later post](https://fest.example/blog/later)\n- [Old post](https://fest.example/blog/old)\n",
    );
  });

  it("leaves other blog paths to the static routes", async () => {
    const { api } = await site(Date.now() - HOUR);
    const other = await api.get("/blog/unknown");
    expect(other.status).toBe(404);
    expect(other.headers["cache-control"]).toBe("no-cache");
  });

  it("registers no route without scheduled posts", async () => {
    const { api } = await startSite();
    expect((await api.get("/api/blog/released")).status).toBe(404);
  });
});
