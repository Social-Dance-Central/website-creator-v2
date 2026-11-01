/**
 * @file app-backend-public.ts
 * @description The published app's view of its festival app backend: the public
 * connection (`AppBackendPublic`) and `appBackendFromPage`, which reads it off a page.
 * Kept apart from the organizer / attendee clients so the code that only needs to know
 * whether a backend exists (`app-config.ts`, the notification hooks) does not pull a
 * whole client into its import graph. `organizer-api.ts` and `app-backend-client.ts`
 * re-export these names, so existing imports keep working.
 * Export-safe: pure, no editor imports.
 */

import { resolveAppBackendConfig } from "@shared/app-backend";

export interface AppBackendPublic {
  /** `https://<ref>.supabase.co` */
  url: string;
  anonKey: string;
}

/**
 * The backend the page was published with, or null for sites without a VALID one: the
 * same check as the export and the editor (`resolveAppBackendConfig`,
 * @shared/app-backend) — a hosted Supabase project URL and a publishable anon key. The
 * local Supabase CLI gateway only in a Vite dev build (never in a published app).
 */
export function appBackendFromPage(page: { app_backend_url?: unknown; app_backend_anon_key?: unknown }): AppBackendPublic | null {
  const config = resolveAppBackendConfig(page, { allowLocalDev: import.meta.env.DEV });
  return config ? { url: config.url, anonKey: config.anonKey } : null;
}
