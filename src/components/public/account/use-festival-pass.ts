/**
 * @file use-festival-pass.ts
 * @description The signed-in account's festival pass for the account screens: loaded once
 * per open (and when the account changes), replaced by every action's answer. `null` =
 * a project without the pass (before schema 14); `undefined` = still loading. And the
 * friends' tickets (schema 18), loaded once the account has its own person. Export-safe.
 */
import { useCallback, useEffect, useState } from "react";
import type { FriendTicket, PassApi, PassState } from "@/lib/public/attendee-pass";

export interface FestivalPassHook {
  state: PassState | null | undefined;
  failed: boolean;
  /** Run an action whose answer is the new pass (choose, save the profile); rethrows. */
  act: (task: () => Promise<PassState | null>) => Promise<void>;
}

export function useFestivalPass(api: PassApi, userId: string | null): FestivalPassHook {
  const [state, setState] = useState<PassState | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setState(undefined);
    setFailed(false);
    api.load().then(
      (next) => { if (!cancelled) setState(next); },
      () => { if (!cancelled) setFailed(true); },
    );
    return () => { cancelled = true; };
  }, [api, userId]);

  const act = useCallback(async (task: () => Promise<PassState | null>) => {
    const next = await task();
    setFailed(false);
    setState(next);
  }, []);

  return { state, failed, act };
}

export interface FriendTicketsHook {
  /** [] while loading, on an older project, or when there are none. */
  list: readonly FriendTicket[];
  /** Give one ticket to an email ("" takes it back); rethrows (PassApiError reason). */
  setEmail: (attendeeId: string, email: string) => Promise<void>;
}

/** The other tickets bought with the account's email, once `personId` (its own person) is known. */
export function useFriendTickets(api: PassApi, personId: string | null): FriendTicketsHook {
  const [list, setList] = useState<readonly FriendTicket[]>([]);

  useEffect(() => {
    setList([]);
    if (!personId) return;
    let cancelled = false;
    // A failure only hides the row: the account works without it.
    api.friends().then(
      (next) => { if (!cancelled) setList(next ?? []); },
      () => {},
    );
    return () => { cancelled = true; };
  }, [api, personId]);

  const setEmail = useCallback(async (attendeeId: string, email: string) => {
    const next = await api.setFriendEmail(attendeeId, email);
    if (next) setList(next);
  }, [api]);

  return { list, setEmail };
}
