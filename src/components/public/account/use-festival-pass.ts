/**
 * @file use-festival-pass.ts
 * @description The signed-in account's festival pass for the account screens: loaded once
 * per open (and when the account changes), replaced by every action's answer. `null` =
 * a project without the pass (before schema 14); `undefined` = still loading. Export-safe.
 */
import { useCallback, useEffect, useState } from "react";
import type { PassApi, PassState } from "@/lib/public/attendee-pass";

export interface FestivalPassHook {
  state: PassState | null | undefined;
  failed: boolean;
  /** Run an action whose answer is the new pass (choose, not me, save the profile); rethrows. */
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
