/**
 * @file AppAccount.tsx
 * @description The attendee-facing Accounts plugin, mounted by PageChrome on every
 * app screen (never in the editor preview): the account button on the app home
 * and the account sheet. A page opened by a sign-in link (`#sdc-login=<token>`,
 * see attendee-account.ts) opens the sheet at once, which asks before it verifies
 * anything (SEC-APP-1), and the token is removed from the address bar first. It shares the page's ONE attendee client
 * with the Notifications plugin (sharedAttendeeApi / sharedAccountApi), so a
 * sign-in reaches the push registration at once. When the Notifications plugin is
 * not on (`syncBookmarks`), it runs the account's bookmark sync itself (otherwise
 * AppNotifications does: one sync per page). Export-safe.
 */
import { useCallback, useEffect, useState } from "react";
import { sharedAttendeeApi } from "@/lib/public/attendee-api";
import { readLoginLinkToken, sharedAccountApi } from "@/lib/public/attendee-account";
import type { AppBackendPublic } from "@/lib/public/app-backend-public";
import { useAttendeeAccount } from "@/hooks/public/use-attendee-account";
import { useBookmarkSync } from "@/hooks/public/use-bookmark-sync";
import { AccountButton } from "./AccountButton";
import { AccountSheet } from "./AccountSheet";

interface AppAccountProps {
  backend: AppBackendPublic;
  /** The account button lives on the app home only (next to the notifications bell). */
  home: boolean;
  /** Run the signed-in account's bookmark sync here (the Notifications plugin is off). */
  syncBookmarks: boolean;
  /** The notifications bell floats top-right as well (no compact footer): sit beside it. */
  besideBell?: boolean;
}

export function AppAccount({ backend, home, syncBookmarks, besideBell = false }: AppAccountProps) {
  const [attendee] = useState(() => sharedAttendeeApi(backend));
  const [api] = useState(() => sharedAccountApi(backend));
  const account = useAttendeeAccount(api);
  const [open, setOpen] = useState(false);
  const [linkToken, setLinkToken] = useState<string | null>(null);
  useBookmarkSync({ api: attendee, active: syncBookmarks && account !== null, account: account?.userId ?? null });

  useEffect(() => {
    const token = readLoginLinkToken(window.location.hash);
    if (!token) return;
    // Out of the address bar (and history) before anything else: the token is a one-time secret.
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    setLinkToken(token);
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setLinkToken(null);
  }, []);

  return (
    <>
      {home && <AccountButton account={account} onOpen={() => { setOpen(true); }} besideBell={besideBell} open={open} />}
      {open && <AccountSheet api={api} account={account} linkToken={linkToken} onClose={close} />}
    </>
  );
}
