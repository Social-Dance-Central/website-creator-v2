/**
 * @file use-organizer-session.ts
 * @description The organizer session of the `/manage` screen: builds the
 * organizer API client for the page's app backend (or takes an injected one),
 * mirrors its session into React state (the client refreshes an expiring token
 * and clears it on a 401) and exposes sign-out. Reports `mounted` so the
 * prerendered shell stays neutral until hydration.
 *
 * The session is kept IN MEMORY only (SEC-PUB-2): `/manage` runs on the published
 * app's origin, where Script and Shortcode blocks that any page editor adds also run,
 * so tokens in localStorage / sessionStorage would be theirs to read. A reload
 * therefore signs the organizer out (they sign in again with a code; the sign-in
 * screen says so). On mount, sessions an older build stored in localStorage
 * (`sdc-organizer-session:*`) are deleted. Export-safe.
 */
import { useEffect, useMemo, useState } from "react";
import {
  appBackendFromPage,
  createMemoryOrganizerSessionStore,
  createOrganizerApi,
  forgetOrganizerSessions,
  type OrganizerApi,
  type OrganizerSession,
} from "@/lib/public/organizer-api";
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
  const api = useMemo(
    () => apiOverride ?? (backend ? createOrganizerApi(backend, { sessionStore: createMemoryOrganizerSessionStore() }) : null),
    [apiOverride, backend],
  );
  const [mounted, setMounted] = useState(false);
  const [session, setSession] = useState<OrganizerSession | null>(null);

  const ownsClient = apiOverride === undefined;
  useEffect(() => {
    // Tokens an older build kept in this origin's localStorage: never read, removed. Not with an
    // injected client (the editor's /dev/manage harness runs on the editor origin, whose own
    // persisted organizer sessions must stay).
    if (ownsClient) forgetOrganizerSessions();
  }, [ownsClient]);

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
