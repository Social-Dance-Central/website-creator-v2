import { describe, expect, it } from "vitest";
import {
  classifySupabaseKey,
  isPublicAnonKey,
  isVapidPublicKey,
  parseAppBackendUrl,
  parsePublishedAppUrl,
  resolveAppBackendConfig,
} from "../app-backend.js";

const REF = "abcdefghijklmnopqrst";
const jwt = (claims: object) =>
  `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;
const VAPID = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString("base64url");

describe("parseAppBackendUrl", () => {
  it("accepts a hosted project URL and normalises it to its origin", () => {
    expect(parseAppBackendUrl(` https://${REF}.supabase.co/ `)).toEqual({ ok: true, origin: `https://${REF}.supabase.co`, local: false });
    expect(parseAppBackendUrl(`https://${REF.toUpperCase()}.SUPABASE.CO`)).toMatchObject({ ok: true, origin: `https://${REF}.supabase.co` });
  });

  it.each([
    ["", "empty"],
    ["not a url", "invalid"],
    [`http://${REF}.supabase.co`, "not_https"],
    [`https://${REF}.supabase.co/rest/v1`, "has_path"],
    [`https://${REF}.supabase.co/?x=1`, "has_path"],
    [`https://${REF}.supabase.co/#x`, "has_path"],
    [`https://user:pw@${REF}.supabase.co`, "has_credentials"],
    [`https://${REF}.supabase.co:8443`, "not_supabase"],
    ["https://example.com", "not_supabase"],
    [`https://${REF}.supabase.co.evil.com`, "not_supabase"],
    ["https://short.supabase.co", "not_supabase"],
    ["https://169.254.169.254", "not_supabase"],
    ["http://127.0.0.1:54321", "not_https"],
  ])("rejects %s (%s)", (raw, reason) => {
    expect(parseAppBackendUrl(raw)).toEqual({ ok: false, reason });
  });

  it("accepts the local CLI gateway only when allowed (dev)", () => {
    expect(parseAppBackendUrl("http://127.0.0.1:54321", { allowLocalDev: true })).toEqual({ ok: true, origin: "http://127.0.0.1:54321", local: true });
    expect(parseAppBackendUrl("http://127.0.0.1:8080", { allowLocalDev: true })).toEqual({ ok: false, reason: "not_https" });
  });
});

describe("parsePublishedAppUrl", () => {
  it("accepts any https origin (Railway or the festival's own domain), normalised", () => {
    expect(parsePublishedAppUrl(" https://bachata-beyond-2026-production.up.railway.app/ ")).toEqual({ ok: true, origin: "https://bachata-beyond-2026-production.up.railway.app" });
    expect(parsePublishedAppUrl("https://Social.Festival.COM")).toEqual({ ok: true, origin: "https://social.festival.com" });
    expect(parsePublishedAppUrl("https://social.festival.com:8443")).toEqual({ ok: true, origin: "https://social.festival.com:8443" });
  });

  it.each([
    ["", "empty"],
    ["   ", "empty"],
    ["not a url", "invalid"],
    ["social.festival.com", "invalid"],
    [`https://${"a".repeat(200)}.com`, "invalid"],
    ["javascript:alert(1)", "invalid"],
    ["http://social.festival.com", "not_https"],
    ["ftp://social.festival.com", "not_https"],
    ["https://social.festival.com/app", "has_path"],
    ["https://social.festival.com/?x=1", "has_path"],
    ["https://social.festival.com/#x", "has_path"],
    ["https://user:pw@social.festival.com", "has_credentials"],
    ["http://localhost:8080", "not_https"],
  ])("rejects %s (%s)", (raw, reason) => {
    expect(parsePublishedAppUrl(raw)).toEqual({ ok: false, reason });
  });

  it("accepts plain http only for loopback, and only when allowed (dev)", () => {
    expect(parsePublishedAppUrl("http://localhost:8080", { allowLocalDev: true })).toEqual({ ok: true, origin: "http://localhost:8080" });
    expect(parsePublishedAppUrl("http://127.0.0.1:3000/", { allowLocalDev: true })).toEqual({ ok: true, origin: "http://127.0.0.1:3000" });
    expect(parsePublishedAppUrl("http://social.festival.com", { allowLocalDev: true })).toEqual({ ok: false, reason: "not_https" });
  });
});

describe("Supabase key shapes", () => {
  it("classifies new-style and legacy JWT keys", () => {
    expect(classifySupabaseKey("sb_publishable_abc")).toBe("publishable");
    expect(classifySupabaseKey("sb_secret_abc")).toBe("secret");
    expect(classifySupabaseKey(jwt({ role: "anon" }))).toBe("publishable");
    expect(classifySupabaseKey(jwt({ role: "service_role" }))).toBe("secret");
    expect(classifySupabaseKey(jwt({ role: "authenticated" }))).toBe("unknown");
    expect(classifySupabaseKey("garbage")).toBe("unknown");
    expect(classifySupabaseKey("a.b!.c")).toBe("unknown");
  });

  it("only treats publishable keys as safe to publish", () => {
    expect(isPublicAnonKey("sb_publishable_abc")).toBe(true);
    expect(isPublicAnonKey(jwt({ role: "anon" }))).toBe(true);
    expect(isPublicAnonKey("sb_secret_abc")).toBe(false);
    expect(isPublicAnonKey(jwt({ role: "service_role" }))).toBe(false);
    expect(isPublicAnonKey("garbage")).toBe(false);
  });

  it("recognises a VAPID public key (65-byte uncompressed point, base64url)", () => {
    expect(isVapidPublicKey(VAPID)).toBe(true);
    expect(isVapidPublicKey(Buffer.alloc(65, 4).toString("base64"))).toBe(false); // padded/std alphabet → not base64url
    expect(isVapidPublicKey(Buffer.concat([Buffer.from([2]), Buffer.alloc(64)]).toString("base64url"))).toBe(false);
    expect(isVapidPublicKey(Buffer.alloc(32, 4).toString("base64url"))).toBe(false);
    // The one push-key check for every caller: non-strings are never keys; surrounding blanks are ignored.
    expect(isVapidPublicKey(undefined)).toBe(false);
    expect(isVapidPublicKey(null)).toBe(false);
    expect(isVapidPublicKey(65)).toBe(false);
    expect(isVapidPublicKey(` ${VAPID} `)).toBe(true);
    // The old client regex shape (87 chars, leading "B") is not enough: 0x05 is not an uncompressed point.
    expect(isVapidPublicKey("BQ" + "A".repeat(85))).toBe(false);
  });
});

describe("resolveAppBackendConfig", () => {
  const page = { app_backend_url: `https://${REF}.supabase.co/`, app_backend_anon_key: "sb_publishable_x", app_push_public_key: VAPID };

  it("returns the bakeable public config", () => {
    expect(resolveAppBackendConfig(page)).toEqual({ url: `https://${REF}.supabase.co`, anonKey: "sb_publishable_x", pushPublicKey: VAPID });
  });

  it("never bakes a secret key or an invalid URL", () => {
    expect(resolveAppBackendConfig({ ...page, app_backend_anon_key: "sb_secret_x" })).toBeNull();
    expect(resolveAppBackendConfig({ ...page, app_backend_url: "https://example.com" })).toBeNull();
    expect(resolveAppBackendConfig({})).toBeNull();
  });

  it("drops a malformed push key instead of baking it", () => {
    expect(resolveAppBackendConfig({ ...page, app_push_public_key: "nope" })?.pushPublicKey).toBe("");
  });
});
