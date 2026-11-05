/**
 * @file announcement-inbox.ts
 * @description The rules of the app's announcement inbox (Notifications plugin),
 * pure so they are tested on their own: which announcements are unread, which one
 * the "new announcement" banner shows, and the two device-local markers behind both,
 * kept in localStorage per festival project (a phone can hold two festivals' apps):
 *
 * - `read`: the publish time of the newest announcement the attendee has seen in the
 *   open inbox. Everything published after it is unread (the bell's badge). Before
 *   the inbox was ever opened, every published announcement is unread.
 * - `banner`: the publish time of the newest announcement the banner (or the popup a
 *   push opened) has already shown, so the banner shows each new announcement ONCE and
 *   never one the attendee has read.
 *
 * Both markers are publish times served by the festival project, never the phone's
 * clock, so a phone set to the wrong time cannot hide or repeat announcements. A
 * marker that is not a valid ISO time reads as unset. Export-safe.
 */
import type { AppBackendPublic } from "./app-backend-client";
import type { PublishedAnnouncement } from "./attendee-api";
import { readStorageString, writeStorageString } from "../storage";

/** Unread counts above this show as "9+". */
export const UNREAD_BADGE_MAX = 9;

function projectHost(backend: AppBackendPublic): string {
  try {
    return new URL(backend.url).host;
  } catch {
    return backend.url;
  }
}

export function inboxReadKey(backend: AppBackendPublic): string {
  return `sdc-inbox-read:${projectHost(backend)}`;
}

export function inboxBannerKey(backend: AppBackendPublic): string {
  return `sdc-inbox-banner:${projectHost(backend)}`;
}

/** A stored marker as epoch ms, or null when unset or unreadable. */
export function readMarker(key: string): number | null {
  const raw = readStorageString(key);
  const at = raw ? Date.parse(raw) : Number.NaN;
  return Number.isNaN(at) ? null : at;
}

/** Move a marker forward to `iso` (never back: an older list must not resurrect read announcements). */
export function advanceMarker(key: string, iso: string): number | null {
  const at = Date.parse(iso);
  const current = readMarker(key);
  if (Number.isNaN(at)) return current;
  if (current !== null && current >= at) return current;
  writeStorageString(key, new Date(at).toISOString());
  return at;
}

const publishedAt = (a: PublishedAnnouncement): number => Date.parse(a.publishAt);

/** The newest publish time in `list` (ISO as served), or null for an empty list. */
export function newestPublishAt(list: readonly PublishedAnnouncement[]): string | null {
  let newest: PublishedAnnouncement | null = null;
  for (const a of list) if (!newest || publishedAt(a) > publishedAt(newest)) newest = a;
  return newest ? newest.publishAt : null;
}

/** Whether `a` was published after the read marker (every announcement, before the inbox was first opened). */
export function isUnread(a: PublishedAnnouncement, read: number | null): boolean {
  return read === null || publishedAt(a) > read;
}

export function unreadCount(list: readonly PublishedAnnouncement[], read: number | null): number {
  return list.filter((a) => isUnread(a, read)).length;
}

/** The badge text: the count, "9+" above {@link UNREAD_BADGE_MAX}, "" for none. */
export function unreadBadgeText(count: number): string {
  if (count <= 0) return "";
  return count > UNREAD_BADGE_MAX ? `${String(UNREAD_BADGE_MAX)}+` : String(count);
}

const RELATIVE_STEPS: readonly [Intl.RelativeTimeFormatUnit, number][] = [
  ["second", 60],
  ["minute", 60],
  ["hour", 24],
  ["day", 7],
  ["week", 4.35],
  ["month", 12],
  ["year", Number.POSITIVE_INFINITY],
];

/**
 * "5 minutes ago" / "yesterday" in `lang` (Intl.RelativeTimeFormat, so every language
 * the browser knows, no strings of ours). A publish time a little ahead of the phone's
 * clock (a phone running slow) reads as "now", never "in 2 minutes".
 */
export function relativeTime(iso: string, lang: string | undefined, now: number): string {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return "";
  let value = Math.min(0, (at - now) / 1000);
  let format: Intl.RelativeTimeFormat;
  try {
    format = new Intl.RelativeTimeFormat(lang || "en", { numeric: "auto" });
  } catch {
    format = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  }
  for (const [unit, size] of RELATIVE_STEPS) {
    if (Math.abs(value) < size || unit === "year") return format.format(Math.round(value), unit);
    value /= size;
  }
  return "";
}

/**
 * The announcement the banner shows: the newest one that is unread AND newer than
 * everything a banner or popup already showed; null when there is none.
 */
export function bannerCandidate(
  list: readonly PublishedAnnouncement[],
  read: number | null,
  bannered: number | null,
): PublishedAnnouncement | null {
  let best: PublishedAnnouncement | null = null;
  for (const a of list) {
    if (!isUnread(a, read) || (bannered !== null && publishedAt(a) <= bannered)) continue;
    if (!best || publishedAt(a) > publishedAt(best)) best = a;
  }
  return best;
}
