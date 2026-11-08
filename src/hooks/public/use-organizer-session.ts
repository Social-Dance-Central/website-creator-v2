/**
 * @file use-organizer-session.ts
 * @description The organizer session of the `/manage` screen: builds the
 * organizer API client for the page's app backend (or takes an injected one),
 * mirrors its session into React state (the client refreshes an expiring token
 * and clears it on a 401) and exposes sign-out. Reports `mounted` so the
 * prerendered shell stays neutral until hydration.
 *
 * On the staff app's own address (`app_manage_url`) the session is SAVED on the device
 * (localStorage), so organizers stay signed in until they sign out: that host serves only
 * /manage (server.js STAFF_HOST redirects every page there), so no author page, and none
 * of the Script or Shortcode blocks page editors add, ever runs on its origin. Anywhere
 * else `/manage` shares the site's origin with those scripts, so the session is kept IN
 * MEMORY only (a reload signs out; the sign-in screen says so) and sessions an older
 * build stored there (`sdc-organizer-session:*`) are deleted on mount. Export-safe.
 */
import { useEffect, useMemo, useState } from "react";
import {
  appBackendFromPage,
  createMemoryOrganizerSessionStore,
  createOrganizerApi,
  forgetOrganizerSessions,
  persistentOrganizerSessionStore,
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
  /** The session survives a reload (the staff app's own address). */
  staysSignedIn: boolean;
  signOut: () => void;
}

/** The https host of an address, lower case; null when it is not one. */
function httpsHost(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.host.toLowerCase() : null;
  } catch {
    return null;
  }
}

/**
 * Is `host` the staff app's own address (`app_manage_url`)? Never when that address is also the
 * site's canonical address, where author pages are served.
 */
export function isStaffAppAddress(page: Partial<Page>, host: string): boolean {
  const staff = httpsHost(page.app_manage_url);
  if (!staff || staff !== host.toLowerCase()) return false;
  return httpsHost(page.canonical_url) !== staff;
}

export function useOrganizerSession(page: Partial<Page>, apiOverride?: OrganizerApi): OrganizerSessionState {
  const backend = useMemo(() => appBackendFromPage(page), [page]);
  const ownsClient = apiOverride === undefined;
  const staysSignedIn = useMemo(
    () => ownsClient && typeof window !== "undefined" && isStaffAppAddress(page, window.location.host),
    [ownsClient, page],
  );
  const api = useMemo(
    () =>
      apiOverride ??
      (backend
        ? createOrganizerApi(backend, { sessionStore: staysSignedIn ? persistentOrganizerSessionStore : createMemoryOrganizerSessionStore() })
        : null),
    [apiOverride, backend, staysSignedIn],
  );
  const [mounted, setMounted] = useState(false);
  const [session, setSession] = useState<OrganizerSession | null>(null);

  useEffect(() => {
    // Tokens an older build kept in this origin's localStorage: never read, removed. Not on the
    // staff app's address (they are this screen's own saved session), nor with an injected client
    // (the editor's /dev/manage harness runs on the editor origin, whose own sessions must stay).
    if (ownsClient && !staysSignedIn) forgetOrganizerSessions();
  }, [ownsClient, staysSignedIn]);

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
    staysSignedIn,
    signOut: () => {
      void api?.signOut();
    },
  };
}
