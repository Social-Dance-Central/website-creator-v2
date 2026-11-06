/**
 * @file use-festival-organizer.ts
 * @description The editor's organizer access to a page's festival app backend (the
 * festival's own Supabase project): the page's backend through the ONE validator
 * (`resolveAppBackendConfig`, @shared/app-backend; the local CLI gateway only in dev),
 * ONE organizer client per backend for the whole editor session (so signing in in the
 * Notifications tab also signs in the Schedule tab's "Publish scores", and the other
 * way round), and its live session. The session itself is the organizer client's
 * (stored per project in localStorage, refreshed on use, cleared on a 401 or by the
 * editor's logout). Editor-only.
 */
import { useEffect, useMemo, useState } from "react";
import { resolveAppBackendConfig } from "@shared/app-backend";
import { createOrganizerApi, persistentOrganizerSessionStore, type OrganizerApi, type OrganizerSession } from "@/lib/public/organizer-api";
import type { AppBackendPublic } from "@/lib/public/app-backend-public";
import type { Page } from "@/types";

const allowLocalDev = import.meta.env.DEV;
const clients = new Map<string, OrganizerApi>();

/** The editor's one organizer client for `backend` (created on first use). */
export function festivalOrganizerApi(backend: AppBackendPublic): OrganizerApi {
  const key = `${backend.url}\n${backend.anonKey}`;
  let api = clients.get(key);
  if (!api) {
    // Persistent on purpose (opt-in, SEC-APP-5): no author script runs on the editor origin.
    api = createOrganizerApi({ url: backend.url, anonKey: backend.anonKey }, { sessionStore: persistentOrganizerSessionStore });
    clients.set(key, api);
  }
  return api;
}

/** Test seam: forget the cached clients. @internal */
export function resetFestivalOrganizerClients(): void {
  clients.clear();
}

/** The page's festival backend (null without a valid one), from its three public settings. */
export function useFestivalBackend(page: Pick<Partial<Page>, "app_backend_url" | "app_backend_anon_key" | "app_push_public_key">) {
  const { app_backend_url: url, app_backend_anon_key: anonKey, app_push_public_key: pushKey } = page;
  // Memoized on the primitives: the page object changes on every edit.
  return useMemo(
    () => resolveAppBackendConfig({ app_backend_url: url, app_backend_anon_key: anonKey, app_push_public_key: pushKey }, { allowLocalDev }),
    [url, anonKey, pushKey],
  );
}

/** The organizer session of `api` (null while signed out or without a client). */
export function useOrganizerSessionOf(api: OrganizerApi | null): OrganizerSession | null {
  const [session, setSession] = useState<OrganizerSession | null>(api?.session ?? null);
  useEffect(() => {
    if (!api) {
      setSession(null);
      return;
    }
    setSession(api.session);
    return api.onSession(setSession);
  }, [api]);
  return session;
}

export interface FestivalOrganizer {
  backend: ReturnType<typeof resolveAppBackendConfig>;
  api: OrganizerApi | null;
  session: OrganizerSession | null;
}

/** Backend, shared organizer client and session for a page (`apiOverride`: tests). */
export function useFestivalOrganizer(
  page: Pick<Partial<Page>, "app_backend_url" | "app_backend_anon_key" | "app_push_public_key">,
  apiOverride?: OrganizerApi | null,
): FestivalOrganizer {
  const backend = useFestivalBackend(page);
  const api = useMemo(
    () => (apiOverride !== undefined ? apiOverride : backend ? festivalOrganizerApi(backend) : null),
    [apiOverride, backend],
  );
  const session = useOrganizerSessionOf(api);
  return { backend, api, session };
}
