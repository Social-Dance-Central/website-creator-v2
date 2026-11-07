/**
 * @file AppAccount.tsx
 * @description The attendee-facing Accounts plugin, mounted by PageChrome on every
 * app screen (never in the editor preview): the account button on the app home
 * and the account sheet. A page opened by a sign-in link (`#sdc-login=<token>`,
 * see attendee-account.ts) opens the sheet at once, which asks before it verifies
 * anything; the exported head script has already taken the token out of the
 * address bar, before any analytics ran (`takeLoginLinkToken`). It shares the page's ONE attendee client
 * with the Notifications plugin (sharedAttendeeApi / sharedAccountApi), so a
 * sign-in reaches the push registration at once. When the Notifications plugin is
 * not on (`syncBookmarks`), it runs the account's bookmark sync itself (otherwise
 * AppNotifications does: one sync per page). When the client signed the device out
 * because the account's address became an organizer's, it opens the
 * sheet with that notice. Export-safe.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Page } from "@/types";
import { rankTeams, scheduleFromSections } from "@/lib/public/schedule";
import { useLiveTeams } from "@/hooks/public/use-live-scores";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { sharedAttendeeApi } from "@/lib/public/attendee-api";
import { sharedAccountApi, takeLoginLinkToken, type AccountErrorReason } from "@/lib/public/attendee-account";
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
  /** The page (its Schedule section holds the teams), for the account's team card; with Teams & scores on. */
  page?: Page;
  teams?: boolean;
}

export function AppAccount({ backend, home, syncBookmarks, besideBell = false, page, teams: teamsOn = false }: AppAccountProps) {
  const lang = usePublicLanguageCode();
  // The festival's teams with their live points (as the home scoreboard shows them), ranked.
  const scheduleTeams = useMemo(
    () => (teamsOn && page ? scheduleFromSections(page.sections, { teams: true, mySchedule: false, language: lang }).teams : []),
    [teamsOn, page, lang],
  );
  const liveTeams = useLiveTeams(scheduleTeams);
  const teams = useMemo(() => rankTeams(liveTeams), [liveTeams]);
  const [attendee] = useState(() => sharedAttendeeApi(backend));
  const [api] = useState(() => sharedAccountApi(backend));
  const account = useAttendeeAccount(api);
  const [open, setOpen] = useState(false);
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [notice, setNotice] = useState<AccountErrorReason | null>(null);
  useBookmarkSync({ api: attendee, active: syncBookmarks && account !== null, account: account?.userId ?? null });

  // The account's address became an organizer's, so the client signed this device out:
  // open the sheet and say why (now, or when it happened before this mounted).
  useEffect(() => {
    const check = () => {
      if (!api.takeOrganizerNotice()) return;
      setNotice("organizer_signed_out");
      setOpen(true);
    };
    check();
    return api.onChange(check);
  }, [api]);

  useEffect(() => {
    // Handed over by the head script (or, without it, taken out of the address bar here): one-time secret.
    const token = takeLoginLinkToken(window);
    if (!token) return;
    setLinkToken(token);
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setLinkToken(null);
    setNotice(null);
  }, []);

  return (
    <>
      {home && <AccountButton account={account} onOpen={() => { setOpen(true); }} besideBell={besideBell} open={open} />}
      {/* Keyed on the notice: an already open sheet starts over to show it. */}
      {open && <AccountSheet key={notice ?? "sheet"} api={api} account={account} linkToken={linkToken} initialError={notice} teams={teams} onClose={close} />}
    </>
  );
}
