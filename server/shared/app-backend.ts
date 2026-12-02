/**
 * @file app-backend.ts
 * @description Pure, dependency-free rules for a festival app's "app backend": the
 * separate Supabase project (one per festival, never the editor's own) that holds
 * attendee data — anonymous attendee identities, push subscriptions, synced
 * bookmarks, announcements and delivery logs, and (schema 2) the attendee list
 * with ticket and wristband ids behind the wristband QR codes.
 *
 * The editor only ever stores the PUBLIC half of the connection on the page
 * (`app_backend_url`, `app_backend_anon_key`, `app_push_public_key`); secrets (the
 * project's service key, the VAPID private key) live solely as env vars on the
 * published app's own Railway service. These helpers decide what counts as a valid
 * public value, for the editor UI (Admin → App backend), for the export, which
 * bakes only values that pass here into the published server.js, and for the
 * published app's client, which goes live with a backend / push key only when it
 * passes here too (one rule everywhere).
 *
 * Browser-safe on purpose (no Node globals; its only import is the shared base64url
 * codec): it is on the eslint allow-list of `@shared/*` modules the client may import.
 * The app-project schema lives in `supabase-app/` (NOT supabase/migrations, which
 * apply to the editor DB).
 */
import { base64UrlToBytes } from "./base64url.js";

/** `app_schema_version` the editor expects the festival project to be at (supabase-app/migrations). */
export const EXPECTED_APP_SCHEMA_VERSION = 42;

/** Every table the app schema creates; the health check requires RLS on each one. */
export const APP_BACKEND_TABLES = [
  "app_schema_version",
  "app_organizers",
  "push_subscriptions",
  "bookmarks",
  "announcements",
  "announcement_deliveries",
  "reminders_sent",
  "live_scores",
  "live_scores_meta",
  "attendees",
  "wristband_codes",
  "ticket_imports",
  "tickets",
  "wristband_events",
  "wristband_blocks",
  "account_emails",
  "link_rejections",
  "claim_tokens",
  "claim_failures",
  "points_awards",
  "points_settings",
  "points_events",
  "team_groups",
  "team_points_presets",
  "team_points_awards",
  "poll_votes",
  "pool_options",
  "pool_questions",
  "pool_text_answers",
  "surveys",
  "survey_submissions",
  "survey_responses",
] as const;

/** Hosted Supabase project URLs: `https://<20-char project ref>.supabase.co`. */
const HOSTED_HOST = /^[a-z0-9]{20}\.supabase\.co$/;

/** The Supabase CLI's local API gateway; accepted only with `allowLocalDev` (never in production). */
const LOCAL_DEV_ORIGINS = new Set(["http://127.0.0.1:54321", "http://localhost:54321"]);

export type AppBackendUrlResult =
  | { ok: true; origin: string; local: boolean }
  | { ok: false; reason: "empty" | "invalid" | "not_https" | "has_path" | "has_credentials" | "not_supabase" };

/**
 * Validate an app-backend project URL and normalise it to its origin: only
 * `https://<ref>.supabase.co` (or, with `allowLocalDev`, the local CLI gateway).
 * No credentials, port, path, query or hash (a bare trailing slash is fine), so
 * whatever is baked into a published app can only point at a Supabase API root.
 */
export function parseAppBackendUrl(raw: string, options: { allowLocalDev?: boolean } = {}): AppBackendUrlResult {
  const value = raw.trim();
  if (!value) return { ok: false, reason: "empty" };
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (url.username || url.password) return { ok: false, reason: "has_credentials" };
  if ((url.pathname !== "/" && url.pathname !== "") || url.search || url.hash) return { ok: false, reason: "has_path" };
  if (options.allowLocalDev && LOCAL_DEV_ORIGINS.has(url.origin)) return { ok: true, origin: url.origin, local: true };
  if (url.protocol !== "https:") return { ok: false, reason: "not_https" };
  // URL() drops the default :443, so any remaining port is non-default.
  const host = url.hostname.toLowerCase();
  if (url.port || !HOSTED_HOST.test(host)) return { ok: false, reason: "not_supabase" };
  return { ok: true, origin: `https://${host}`, local: false };
}

/** Same bound as `app_published_url` in src/schemas/page.ts. */
export const PUBLISHED_APP_URL_MAX_LENGTH = 200;

export type PublishedAppUrlResult =
  | { ok: true; origin: string }
  | { ok: false; reason: "empty" | "invalid" | "not_https" | "has_path" | "has_credentials" };

/**
 * Validate the published festival app's address (`app_published_url`, Admin → App
 * backend) and normalise it to its origin. The editor sends the organizer's
 * festival-project access token to this origin ("Send now" / "Clean"), so only
 * `https:` qualifies — plain `http:` only for loopback with `allowLocalDev` — and
 * nothing but an origin: no credentials, path, query or hash (a bare trailing slash
 * is fine). The scheme must be explicit; any https host and port is allowed (a
 * Railway `*.up.railway.app` address or the festival's own domain).
 */
export function parsePublishedAppUrl(raw: string, options: { allowLocalDev?: boolean } = {}): PublishedAppUrlResult {
  const value = raw.trim();
  if (!value) return { ok: false, reason: "empty" };
  if (value.length > PUBLISHED_APP_URL_MAX_LENGTH || !/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) return { ok: false, reason: "invalid" };
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (url.username || url.password) return { ok: false, reason: "has_credentials" };
  if ((url.pathname !== "/" && url.pathname !== "") || url.search || url.hash) return { ok: false, reason: "has_path" };
  if (url.protocol === "https:") return { ok: true, origin: url.origin };
  const loopback = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (options.allowLocalDev && url.protocol === "http:" && loopback) return { ok: true, origin: url.origin };
  return { ok: false, reason: "not_https" };
}

export type SupabaseKeyKind = "publishable" | "secret" | "unknown";

/**
 * Classify a Supabase API key without verifying it: new-style
 * `sb_publishable_…` / `sb_secret_…` keys by prefix, legacy JWT keys by their
 * `role` claim (`anon` → publishable, `service_role` → secret). Used to stop a
 * secret key ever being stored as the public key — that value is published.
 */
export function classifySupabaseKey(raw: string): SupabaseKeyKind {
  const key = raw.trim();
  if (key.startsWith("sb_publishable_")) return "publishable";
  if (key.startsWith("sb_secret_")) return "secret";
  const parts = key.split(".");
  if (parts.length !== 3) return "unknown";
  const role = jwtRole(parts[1] ?? "");
  if (role === "anon") return "publishable";
  if (role === "service_role" || role === "supabase_admin") return "secret";
  return "unknown";
}

/**
 * Whether `raw` may be stored/baked as the public (anon) key: a publishable key
 * by shape. Unknown shapes are refused too — better a clear "that is not the
 * anon key" than publishing something we cannot classify.
 */
export function isPublicAnonKey(raw: string): boolean {
  return raw.trim().length <= 2048 && classifySupabaseKey(raw) === "publishable";
}

/**
 * A VAPID public key as the `web-push` library and PushManager expect it: an
 * uncompressed P-256 point (65 bytes, leading 0x04), base64url without padding
 * (surrounding whitespace is ignored; callers use the trimmed value). The ONE push-key
 * check: the published app (resolveAppConfig), the editor and the export all use it.
 */
export function isVapidPublicKey(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  const bytes = base64UrlToBytes(raw.trim());
  return bytes !== null && bytes.length === 65 && bytes[0] === 0x04;
}

function jwtRole(payloadSegment: string): string | null {
  const bytes = base64UrlToBytes(payloadSegment);
  if (!bytes) return null;
  try {
    const claims = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    if (typeof claims !== "object" || claims === null) return null;
    const role = (claims as { role?: unknown }).role;
    return typeof role === "string" ? role : null;
  } catch {
    return null;
  }
}

/** The public app-backend settings a published app is built with, or null when incomplete/invalid. */
export interface AppBackendPublicConfig {
  url: string;
  anonKey: string;
  /** "" when push keys were never generated. */
  pushPublicKey: string;
}

/**
 * Resolve the page's public app-backend settings into what an export may bake.
 * Returns null unless the URL and anon key are both valid; a malformed push key
 * is dropped (""), never baked. Never returns a secret-shaped key.
 *
 * The ONE backend-config check: the export (pageData + server.js), the editor and the
 * published app's client (app-backend-public.ts `appBackendFromPage`, which feeds
 * resolveAppConfig and the attendee / organizer APIs) all call it. `allowLocalDev`
 * (the local Supabase CLI gateway) only outside production: a non-production worker,
 * and in the browser only a Vite dev build (`import.meta.env.DEV`).
 */
export function resolveAppBackendConfig(
  page: { app_backend_url?: unknown; app_backend_anon_key?: unknown; app_push_public_key?: unknown },
  options: { allowLocalDev?: boolean } = {},
): AppBackendPublicConfig | null {
  const url = typeof page.app_backend_url === "string" ? parseAppBackendUrl(page.app_backend_url, options) : null;
  const anonKey = typeof page.app_backend_anon_key === "string" ? page.app_backend_anon_key.trim() : "";
  if (!url?.ok || !isPublicAnonKey(anonKey)) return null;
  const push = typeof page.app_push_public_key === "string" ? page.app_push_public_key.trim() : "";
  return { url: url.origin, anonKey, pushPublicKey: isVapidPublicKey(push) ? push : "" };
}
