/**
 * @file server/web/services/supabase.ts
 * @description The two Supabase clients the web server is allowed to build.
 *
 * These used to be copy-pasted private factories in five modules (auth,
 * authorize, exports, form-config, health-checks), each with slightly different
 * options and error strings. That drift is dangerous: the service-role client
 * bypasses RLS, so "which key does this call use" must be obvious and uniform.
 *
 * - {@link getServiceRoleClient} — RLS-bypassing. Memoized for the process:
 *   `createClient` is not free and every request-scoped instance used to add
 *   another set of auth timers. Authorization must therefore be explicit
 *   (see `authorizePage`), never implied by the client.
 * - {@link createUserScopedClient} — anon key + the caller's bearer token, so
 *   PostgREST evaluates RLS as that user. Per-call: it is bound to one token.
 *
 * Both disable session persistence/refresh: there is no browser storage here,
 * and a live refresh timer keeps the event loop busy (server/web/services/
 * __tests__/health-checks.test.ts asserts the timer count stays at zero).
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";

/** Server-side clients never persist or refresh a session. */
const SERVER_AUTH_OPTIONS = {
  autoRefreshToken: false,
  persistSession: false,
  detectSessionInUrl: false,
} as const;

let serviceRoleClient: SupabaseClient | null = null;

/**
 * The process-wide service-role client. Throws when the service key or project
 * URL is missing — callers turn that into a 500 ("not configured"), never into
 * an unauthenticated fallback.
 */
export function getServiceRoleClient(): SupabaseClient {
  if (serviceRoleClient) return serviceRoleClient;

  const url = env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase service client not configured");

  serviceRoleClient = createClient(url, key, { auth: SERVER_AUTH_OPTIONS });
  return serviceRoleClient;
}

/**
 * A client that acts as the caller: the anon key plus their bearer token, so
 * every query is evaluated under that user's RLS policies.
 */
export function createUserScopedClient(accessToken: string): SupabaseClient {
  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase not configured");

  // The `global.headers` option narrows one of createClient's generics; the
  // cast keeps both factories on the same erased client type.
  return createClient(url, key, {
    auth: SERVER_AUTH_OPTIONS,
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  }) as SupabaseClient;
}

/**
 * Drop the memoized service-role client.
 *
 * Test-only: suites swap the mocked `createClient` return value (and the mocked
 * `env`) between cases, and a memo captured by the first case would silently
 * serve every later one. Call it from `beforeEach`.
 */
export function resetSupabaseClients(): void {
  serviceRoleClient = null;
}
