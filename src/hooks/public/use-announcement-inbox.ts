/**
 * @file use-announcement-inbox.ts
 * @description The app's announcement inbox state (Notifications plugin): the
 * published announcements (read with the public anon key and no session, so it works
 * without push permission, iPhone Safari included), the unread count for the bell's
 * badge (an announcement closed in the popup counts as read), the open/closed inbox, and the ONE "new announcement" banner shown on app open
 * or return to the foreground (rules in src/lib/public/announcement-inbox.ts).
 *
 * Fetching: on mount, when the app comes back to the foreground (visibilitychange →
 * visible, at most once per {@link INBOX_FOREGROUND_MIN_MS}), when the inbox opens, and
 * every {@link INBOX_POLL_MS} while the app is visible (never in the background). A
 * failed read never retries in a loop: the next poll waits twice as long each time, up
 * to {@link INBOX_MAX_BACKOFF_MS}, and the first success resets it. One read at a time.
 * A list read in the last {@link INBOX_REUSE_MS} is reused across remounts (each app
 * screen mounts the plugin again), so moving between pages costs no request.
 * Everything starts empty and loads after mount (hydration-safe). Export-safe.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { listenForeground } from "@/lib/public/foreground-events";
import { listPublishedAnnouncements, type PublishedAnnouncement } from "@/lib/public/attendee-api";
import type { AppBackendPublic } from "@/lib/public/app-backend-public";
import {
  addSeenId,
  advanceMarker,
  bannerCandidate,
  inboxBannerKey,
  inboxReadKey,
  inboxSeenKey,
  newestPublishAt,
  readMarker,
  readSeenIds,
  unreadCount,
} from "@/lib/public/announcement-inbox";

export const INBOX_POLL_MS = 2 * 60 * 1000;
export const INBOX_MAX_BACKOFF_MS = 16 * 60 * 1000;
export const INBOX_FOREGROUND_MIN_MS = 15 * 1000;
export const INBOX_REUSE_MS = 30 * 1000;

/** The last list read per festival project in this page load (shared by remounts). */
const lastRead = new Map<string, { at: number; items: PublishedAnnouncement[] }>();

/**
 * Test seam: forget the lists read so far.
 * @internal test seam (tests reset the shared inbox cache).
 */
export function resetInboxCache(): void {
  lastRead.clear();
}

/** Why a read ran: only "open" (mount) and "foreground" may show the banner. */
type ReadReason = "open" | "foreground" | "poll" | "inbox" | "push";

export interface UseAnnouncementInboxOptions {
  backend: AppBackendPublic;
  /** Test seam. */
  list?: (backend: AppBackendPublic) => Promise<PublishedAnnouncement[]>;
  /** Test seam (ms between polls). */
  pollMs?: number;
}

export interface AnnouncementInbox {
  /** Published announcements, newest first; null until the first read answered. */
  items: PublishedAnnouncement[] | null;
  /** The last read failed (the list, if any, is the last good one). */
  failed: boolean;
  /** Announcements published after the read marker (the bell's badge). */
  unread: number;
  /** The read marker as it was when the inbox opened: newer items show as new. */
  readBefore: number | null;
  /** The announcement ids read in the popup: never unread, never new. */
  seen: ReadonlySet<string>;
  /** The "new announcement" banner's announcement, or null. */
  banner: PublishedAnnouncement | null;
  open: boolean;
  /** Open (marks everything read and reloads) or close the inbox. */
  setOpen: (open: boolean) => void;
  dismissBanner: () => void;
  /** The popup (a push, its tap or `?nid=`) showed this announcement: never banner it again. */
  markShown: (id: string | undefined) => void;
  /** The attendee closed the popup of this announcement ("Got it"): it is read. */
  markRead: (id: string) => void;
}

const NONE_SEEN: ReadonlySet<string> = new Set();

export function useAnnouncementInbox({ backend, list = listPublishedAnnouncements, pollMs = INBOX_POLL_MS }: UseAnnouncementInboxOptions): AnnouncementInbox {
  const [items, setItems] = useState<PublishedAnnouncement[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [read, setRead] = useState<number | null>(null);
  const [readBefore, setReadBefore] = useState<number | null>(null);
  const [banner, setBanner] = useState<PublishedAnnouncement | null>(null);
  const [open, setOpenState] = useState(false);
  const [seen, setSeen] = useState<ReadonlySet<string>>(NONE_SEEN);

  const openRef = useRef(false);
  const itemsRef = useRef<PublishedAnnouncement[] | null>(null);
  const shownIds = useRef(new Set<string>());
  const readKey = inboxReadKey(backend);
  const bannerKey = inboxBannerKey(backend);
  const seenKey = inboxSeenKey(backend);
  // The latest values for the stable callbacks below (backend and list are constants of the page).
  const latest = useRef({ backend, list, readKey, bannerKey, seenKey });
  useEffect(() => {
    latest.current = { backend, list, readKey, bannerKey, seenKey };
  });

  /** Apply a list: the badge, the read marker while the inbox is open, and (on open/foreground) the banner. */
  const apply = useCallback((next: PublishedAnnouncement[], reason: ReadReason) => {
    const { readKey: rk, bannerKey: bk, seenKey: sk } = latest.current;
    itemsRef.current = next;
    setItems(next);
    // Announcements a popup already showed never get a banner.
    for (const a of next) if (shownIds.current.has(a.id)) advanceMarker(bk, a.publishAt);
    if (openRef.current) {
      // The open inbox shows them: they are read (and never bannered).
      const newest = newestPublishAt(next);
      if (newest) {
        setRead(advanceMarker(rk, newest));
        advanceMarker(bk, newest);
      }
      return;
    }
    const readNow = readMarker(rk);
    const seenNow = readSeenIds(sk);
    setRead(readNow);
    setSeen(seenNow);
    if (reason !== "open" && reason !== "foreground") return;
    const candidate = bannerCandidate(next, readNow, readMarker(bk), seenNow);
    if (candidate) {
      advanceMarker(bk, candidate.publishAt);
      setBanner(candidate);
    }
  }, []);

  const inFlight = useRef(false);
  const failures = useRef(0);
  const lastAttempt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mounted = useRef(true);

  const schedule = useCallback(() => {
    clearTimeout(timer.current);
    if (!mounted.current || document.visibilityState !== "visible") return;
    // Backoff: 2, 4, 8, 16 min after consecutive failures (never a retry loop).
    const delay = Math.min(pollMs * 2 ** failures.current, Math.max(pollMs, INBOX_MAX_BACKOFF_MS));
    timer.current = setTimeout(() => { void load("poll"); }, delay);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `load` is declared below and stable
  }, [pollMs]);

  const load = useCallback(async (reason: ReadReason): Promise<void> => {
    if (inFlight.current) return;
    inFlight.current = true;
    lastAttempt.current = Date.now();
    const { backend: b, list: read } = latest.current;
    try {
      const next = await read(b);
      if (!mounted.current) return;
      lastRead.set(b.url, { at: Date.now(), items: next });
      failures.current = 0;
      setFailed(false);
      apply(next, reason);
    } catch {
      if (!mounted.current) return;
      failures.current = Math.min(failures.current + 1, 8);
      setFailed(true);
    } finally {
      inFlight.current = false;
      schedule();
    }
  }, [apply, schedule]);

  useEffect(() => {
    mounted.current = true;
    const cached = lastRead.get(latest.current.backend.url);
    if (cached && Date.now() - cached.at < INBOX_REUSE_MS) {
      apply(cached.items, "open");
      schedule();
    } else {
      void load("open");
    }
    const stopForeground = listenForeground({
      onHidden: () => { clearTimeout(timer.current); },
      onVisible: () => {
        if (Date.now() - lastAttempt.current < INBOX_FOREGROUND_MIN_MS) {
          schedule();
          return;
        }
        void load("foreground");
      },
    });
    return () => {
      mounted.current = false;
      clearTimeout(timer.current);
      stopForeground();
    };
  }, [apply, load, schedule]);

  const setOpen = useCallback((next: boolean) => {
    if (openRef.current === next) return;
    openRef.current = next;
    setOpenState(next);
    if (!next) return;
    const { readKey: rk, bannerKey: bk } = latest.current;
    setBanner(null);
    // "New" in the open inbox = published after the marker as it was before opening.
    setReadBefore(readMarker(rk));
    const newest = itemsRef.current ? newestPublishAt(itemsRef.current) : null;
    if (newest) {
      setRead(advanceMarker(rk, newest));
      advanceMarker(bk, newest);
    }
    void load("inbox");
  }, [load]);

  const dismissBanner = useCallback(() => {
    setBanner(null);
  }, []);

  const markShown = useCallback((id: string | undefined) => {
    if (id) {
      shownIds.current.add(id);
      const known = itemsRef.current?.find((a) => a.id === id);
      if (known) advanceMarker(latest.current.bannerKey, known.publishAt);
      setBanner((current) => (current && current.id === id ? null : current));
    }
    // A push just arrived: it is probably not in the list yet.
    void load("push");
  }, [load]);

  const markRead = useCallback((id: string) => {
    setSeen(addSeenId(latest.current.seenKey, id));
    setBanner((current) => (current && current.id === id ? null : current));
  }, []);

  return {
    items,
    failed,
    unread: items ? unreadCount(items, read, seen) : 0,
    readBefore,
    seen,
    banner,
    open,
    setOpen,
    dismissBanner,
    markShown,
    markRead,
  };
}
