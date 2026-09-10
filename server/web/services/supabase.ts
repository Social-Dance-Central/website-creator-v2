/**
 * @file server/web/services/supabase.ts
 * @description The only Supabase clients the web server is allowed to build.
 *
 * These used to be copy-pasted private factories in five modules (auth,
 * authorize, exports, form-config, health-checks), each with slightly different
 * options, timeouts and error strings. That drift is dangerous: the
 * service-role client bypasses RLS, so "which key does this call use" must be
 * obvious and uniform.
 *
 * - {@link getServiceRoleClient} — RLS-bypassing. Memoized for the process:
 *   `createClient` is not free and every request-scoped instance used to add
 *   another set of auth timers. Authorization must therefore be explicit
 *   (see `authorizeOwnership`), never implied by the client.
 * - {@link getAnonClient} — anon key only. Used to verify a bearer token via
 *   `auth.getUser(token)`, which takes the token as an argument.
 * - {@link createUserScopedClient} — anon key + the caller's bearer token, so
 *   PostgREST evaluates RLS as that user. Per-call: it is bound to one token.
 *
 * All of them disable session persistence/refresh (there is no browser storage
 * here, and a live refresh timer keeps the event loop busy — see
 * server/web/services/__tests__/health-checks.test.ts) and cap every HTTP call
 * at {@link REQUEST_TIMEOUT_MS} so a hung PostgREST can never hold a request
 * open indefinitely.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";

/**
 * Hard ceiling on any single Supabase HTTP call. Composed with (never
 * replacing) a caller-supplied `AbortSignal`, so per-query `.abortSignal(…)`
 * deadlines still win when they are tighter.
 */
const REQUEST_TIMEOUT_MS = 15_000;

const CLIENT_OPTIONS = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: {
    fetch: (input: Parameters<typeof fetch>[0], init?: RequestInit) => fetch(input, {
      ...init,
      signal: init?.signal
        ? AbortSignal.any([init.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
        : AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }),
  },
};

let serviceRoleClient: SupabaseClient | undefined;
let anonClient: SupabaseClient | undefined;

/**
 * The process-wide service-role client. Throws when the service key or project
 * URL is missing — callers turn that into a 5xx ("not configured"), never into
 * an unauthenticated fallback.
 */
export function getServiceRoleClient(): SupabaseClient {
  const url = env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase service client not configured");
  return serviceRoleClient ??= createClient(url, key, CLIENT_OPTIONS);
}

/** The process-wide anon-key client, used only to verify bearer tokens. */
export function getAnonClient(): SupabaseClient {
  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase not configured");
  return anonClient ??= createClient(url, key, CLIENT_OPTIONS);
}

/**
 * A client that acts as the caller: the anon key plus their bearer token, so
 * every query and RPC is evaluated under that user's RLS policies. Never
 * memoized — it is bound to one token.
 */
export function createUserScopedClient(accessToken: string): SupabaseClient {
  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase not configured");

  // The `global.headers` option narrows one of createClient's generics; the
  // cast keeps every factory here on the same erased client type.
  return createClient(url, key, {
    ...CLIENT_OPTIONS,
    global: { ...CLIENT_OPTIONS.global, headers: { Authorization: `Bearer ${accessToken}` } },
  }) as SupabaseClient;
}

/**
 * Drop the memoized clients.
 *
 * Test-only: suites swap the mocked `createClient` return value (and the mocked
 * `env`) between cases, and a memo captured by the first case would silently
 * serve every later one. Called from `clearAuthenticationCache()`.
 */
export function resetSupabaseClients(): void {
  serviceRoleClient = anonClient = undefined;
}
