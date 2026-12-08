/**
 * @file use-search-setup-proposal.ts
 * @description `useSearchSetupProposal`: the search setup proposal Claude stored for a page
 * (`page_search_setup_proposals`, via the connector's `submit_search_setup`), for the Search &
 * AI visibility panel. Reads it when the panel opens and whenever the editor tab regains focus
 * (the person usually comes back from Claude), and, once the person has asked Claude
 * (`watch`), every few seconds until a newer proposal arrives or `WATCH_MS` passes. Every await
 * re-checks that the panel is still there before touching state. Editor-only.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchSearchSetupProposal, removeSearchSetupProposal, type StoredProposal } from "@/lib/editor/seo/search-setup";

/** How often the panel looks for Claude's proposal after the person asked for it. */
export const PROPOSAL_POLL_MS = 5_000;
/** How long it keeps looking: a review takes Claude well under this. */
export const WATCH_MS = 10 * 60_000;

export interface SearchSetupProposalState {
  stored: StoredProposal | null;
  /** True while the panel looks for a proposal the person has just asked Claude for. */
  watching: boolean;
  /** Start looking for a newer proposal than the one shown. */
  watch: () => void;
  stopWatching: () => void;
  remove: () => Promise<void>;
}

export function useSearchSetupProposal(pageId: string): SearchSetupProposalState {
  const [stored, setStored] = useState<StoredProposal | null>(null);
  const [watchFrom, setWatchFrom] = useState<{ startedAt: number; seen: string | null } | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const read = useCallback(async (isCurrent: () => boolean): Promise<StoredProposal | null> => {
    const proposal = await fetchSearchSetupProposal(pageId);
    if (isCurrent()) setStored(proposal);
    return proposal;
  }, [pageId]);

  useEffect(() => {
    let current = true;
    const isCurrent = () => current;
    void read(isCurrent).catch(() => undefined);
    const onFocus = () => { void read(isCurrent).catch(() => undefined); };
    window.addEventListener("focus", onFocus);
    return () => {
      current = false;
      window.removeEventListener("focus", onFocus);
    };
  }, [read]);

  useEffect(() => {
    if (watchFrom === null) return;
    let current = true;
    const timer = setInterval(() => {
      if (Date.now() - watchFrom.startedAt > WATCH_MS) {
        setWatchFrom(null);
        return;
      }
      void read(() => current)
        .then((proposal) => { if (current && proposal && proposal.proposedAt !== watchFrom.seen) setWatchFrom(null); })
        .catch(() => undefined);
    }, PROPOSAL_POLL_MS);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [watchFrom, read]);

  const watch = useCallback(() => {
    setWatchFrom({ startedAt: Date.now(), seen: stored?.proposedAt ?? null });
  }, [stored]);
  const stopWatching = useCallback(() => { setWatchFrom(null); }, []);

  // Only the proposal on screen is removed; when a newer one replaced it, that one is shown instead.
  const remove = useCallback(async () => {
    if (!stored) return;
    const removed = await removeSearchSetupProposal(pageId, stored.proposedAt);
    if (!mounted.current) return;
    if (removed) setStored(null);
    else await read(() => mounted.current);
  }, [pageId, stored, read]);

  return { stored, watching: watchFrom !== null, watch, stopWatching, remove };
}
