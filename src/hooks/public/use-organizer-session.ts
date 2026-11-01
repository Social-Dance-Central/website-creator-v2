/**
 * @file use-organizer-session.ts
 * @description The organizer session of the `/manage` screen: builds the
 * organizer API client for the page's app backend (or takes an injected one),
 * mirrors its session into React state (the client loads it from storage,
 * refreshes an expiring token and clears it on a 401) and exposes sign-out.
 * Reports `mounted` so the prerendered shell stays neutral until hydration.
 * Export-safe.
 */
import { useEffect, useMemo, useState } from "react";
import { appBackendFromPage, createOrganizerApi, type OrganizerApi, type OrganizerSession } from "@/lib/public/organizer-api";
import type { Page } from "@/types";

export interface OrganizerSessionState {
  /** False during the prerender and the first client pass. */
  mounted: boolean;
  /** Null when the page has no app backend. */
  api: OrganizerApi | null;
  session: OrganizerSession | null;
  signOut: () => void;
}

export function useOrganizerSession(page: Partial<Page>, apiOverride?: OrganizerApi): OrganizerSessionState {
  const backend = useMemo(() => appBackendFromPage(page), [page]);
  const api = useMemo(() => apiOverride ?? (backend ? createOrganizerApi(backend) : null), [apiOverride, backend]);
  const [mounted, setMounted] = useState(false);
  const [session, setSession] = useState<OrganizerSession | null>(null);

  useEffect(() => {
    setMounted(true);
    if (!api) return;
    setSession(api.session);
    return api.onSession(setSession);
  }, [api]);

  return {
    mounted,
    api,
    session,
    signOut: () => {
      void api?.signOut();
    },
  };
}
