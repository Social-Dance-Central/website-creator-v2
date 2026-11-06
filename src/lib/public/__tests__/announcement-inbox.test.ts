import { beforeEach, describe, expect, it } from "vitest";
import {
  SEEN_IDS_MAX,
  addSeenId,
  advanceMarker,
  bannerCandidate,
  inboxBannerKey,
  inboxReadKey,
  inboxSeenKey,
  isUnread,
  newestPublishAt,
  readMarker,
  readSeenIds,
  relativeTime,
  unreadBadgeText,
  unreadCount,
} from "../announcement-inbox";
import type { PublishedAnnouncement } from "../attendee-api";

const a = (id: string, publishAt: string, kind: PublishedAnnouncement["kind"] = "info"): PublishedAnnouncement => ({ id, title: id, body: null, url: null, publishAt, kind });
const list = [a("a3", "2026-11-05T10:30:00Z", "urgent"), a("a2", "2026-11-05T10:00:00Z"), a("a1", "2026-11-05T09:00:00Z")];
const at = (iso: string) => Date.parse(iso);

beforeEach(() => {
  localStorage.clear();
});

describe("announcement inbox rules", () => {
  it("keys both markers per festival project", () => {
    expect(inboxReadKey({ url: "https://abc.supabase.co", anonKey: "k" })).toBe("sdc-inbox-read:abc.supabase.co");
    expect(inboxBannerKey({ url: "https://abc.supabase.co", anonKey: "k" })).toBe("sdc-inbox-banner:abc.supabase.co");
    expect(inboxReadKey({ url: "not a url", anonKey: "k" })).toBe("sdc-inbox-read:not a url");
  });

  it("counts everything unread before the inbox was ever opened, and only newer ones after", () => {
    expect(unreadCount(list, null)).toBe(3);
    expect(unreadCount(list, at("2026-11-05T10:00:00Z"))).toBe(1);
    expect(unreadCount(list, at("2026-11-05T10:30:00Z"))).toBe(0);
    expect(isUnread(list[0] as PublishedAnnouncement, at("2026-11-05T10:29:59Z"))).toBe(true);
    expect(newestPublishAt(list)).toBe("2026-11-05T10:30:00Z");
    expect(newestPublishAt([])).toBeNull();
  });

  it("counts an announcement read in the popup as read, while older unread ones stay unread", () => {
    const key = inboxSeenKey({ url: "https://abc.supabase.co", anonKey: "k" });
    expect(key).toBe("sdc-inbox-seen:abc.supabase.co");
    expect(readSeenIds(key).size).toBe(0);
    const seen = addSeenId(key, "a3");
    expect(readSeenIds(key)).toEqual(new Set(["a3"]));
    expect(unreadCount(list, null, seen)).toBe(2);
    expect(isUnread(list[0] as PublishedAnnouncement, null, seen)).toBe(false);
    // Never bannered either: the newest one not read in the popup is.
    expect(bannerCandidate(list, null, null, seen)?.id).toBe("a2");
    // Unreadable storage reads as none; only the newest ids are kept.
    localStorage.setItem(key, "{");
    expect(readSeenIds(key).size).toBe(0);
    for (let i = 0; i <= SEEN_IDS_MAX; i += 1) addSeenId(key, `id${String(i)}`);
    const kept = readSeenIds(key);
    expect(kept.size).toBe(SEEN_IDS_MAX);
    expect(kept.has("id0")).toBe(false);
    expect(kept.has(`id${String(SEEN_IDS_MAX)}`)).toBe(true);
  });

  it("caps the badge at 9+ and shows nothing for none", () => {
    expect(unreadBadgeText(0)).toBe("");
    expect(unreadBadgeText(3)).toBe("3");
    expect(unreadBadgeText(9)).toBe("9");
    expect(unreadBadgeText(10)).toBe("9+");
  });

  it("banners the newest unread announcement that no banner or popup showed yet", () => {
    expect(bannerCandidate(list, null, null)?.id).toBe("a3");
    // a3 already bannered: nothing newer to show.
    expect(bannerCandidate(list, null, at("2026-11-05T10:30:00Z"))).toBeNull();
    // Read up to a2, a3 bannered → none; a3 not bannered → a3.
    expect(bannerCandidate(list, at("2026-11-05T10:00:00Z"), at("2026-11-05T10:30:00Z"))).toBeNull();
    expect(bannerCandidate(list, at("2026-11-05T10:00:00Z"), at("2026-11-05T10:00:00Z"))?.id).toBe("a3");
    // Everything read: never a banner.
    expect(bannerCandidate(list, at("2026-11-05T10:30:00Z"), null)).toBeNull();
    expect(bannerCandidate([], null, null)).toBeNull();
  });

  it("only moves a marker forward and ignores what is not a time", () => {
    expect(readMarker("k")).toBeNull();
    expect(advanceMarker("k", "2026-11-05T10:00:00Z")).toBe(at("2026-11-05T10:00:00Z"));
    expect(advanceMarker("k", "2026-11-05T09:00:00Z")).toBe(at("2026-11-05T10:00:00Z"));
    expect(advanceMarker("k", "soon")).toBe(at("2026-11-05T10:00:00Z"));
    expect(localStorage.getItem("k")).toBe("2026-11-05T10:00:00.000Z");
    localStorage.setItem("k", "garbage");
    expect(readMarker("k")).toBeNull();
  });

  it("writes relative times in the visitor's language, never in the future", () => {
    const now = at("2026-11-05T10:30:00Z");
    expect(relativeTime("2026-11-05T10:26:00Z", "en", now)).toBe("4 minutes ago");
    expect(relativeTime("2026-11-05T08:30:00Z", "es", now)).toBe("hace 2 horas");
    expect(relativeTime("2026-11-04T10:30:00Z", "en", now)).toBe("yesterday");
    // A phone running slow: the announcement is "now", not "in 2 minutes".
    expect(relativeTime("2026-11-05T10:32:00Z", "en", now)).toBe("now");
    expect(relativeTime("x", "en", now)).toBe("");
    expect(relativeTime("2026-11-05T10:26:00Z", "not-a-locale-%%", now)).toBe("4 minutes ago");
  });
});
