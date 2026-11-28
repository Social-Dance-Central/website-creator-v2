/**
 * @file server/stats/visit-stats.ts
 * @description Visitor statistics for published sites: turns the cookieless page-view
 * beacons (POST /hit on the stats service, app.ts) into daily counters that index.ts
 * writes to `page_visit_stats` every few seconds in one batch (record_page_visit_stats,
 * migration 20261118120000), so a busy site costs one database write per flush.
 *
 * Privacy: nothing that identifies a visitor is stored or kept past the day. A visitor
 * is the hash of IP + user agent + page with a random salt that lives only in this
 * process and is replaced every UTC day, the same idea as Plausible's daily salt. The
 * site sets no cookie and stores nothing in the browser, so no consent banner is needed.
 * The salted hashes are forgotten at the end of the day; a restart of the stats service
 * forgets them sooner (a visitor seen before and after it counts twice that day). The
 * service is separate from the editor so editor deploys never restart it.
 */
import { createHash, randomBytes } from "node:crypto";
import { getLogger } from "../shared/logger.js";

/** The stored dimensions; the CHECK in the migration lists the same values. */
export const VISIT_DIMENSIONS = [
  "total", "path", "country", "referrer", "source", "device", "browser", "os", "language", "click",
] as const;
export type VisitDimension = (typeof VISIT_DIMENSIONS)[number];

/** One page view as the route hands it over (already validated). */
export interface VisitHit {
  pageId: string;
  /** Path on the site, e.g. "/workshops". */
  path: string;
  /** The page that sent the visitor, only on the first view of a visit. */
  referrer?: string | undefined;
  /** `utm_source` of the landing URL, only on the first view of a visit. */
  source?: string | undefined;
  /** True for the first view of a visit (a page load, not an in-site navigation). */
  landing: boolean;
  /** The browser's language, e.g. "es-ES". */
  language?: string | undefined;
  /** Touch screen reported by the browser (iPads say "Macintosh"). */
  touch?: boolean | undefined;
  userAgent: string;
  ip: string;
  /** ISO 3166 code from Cloudflare's CF-IPCountry header. */
  country?: string | undefined;
}

/** A tap on a link that leaves the site, as the route hands it over (already validated). */
export interface ClickHit {
  pageId: string;
  /** Where the link goes, e.g. "https://www.instagram.com/bachatabeyond/". */
  target: string;
  userAgent: string;
  ip: string;
}

/**
 * An outbound link as a stable row value: host without "www." plus path, no query, hash or
 * trailing slash ("instagram.com/bachatabeyond"); "" for anything that is not http(s).
 */
export function clickTarget(target: string): string {
  try {
    const url = new URL(target);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const path = url.pathname.replace(/\/{2,}/g, "/").replace(/\/+$/, "");
    return (host + path).slice(0, MAX_VALUE_LENGTH);
  } catch {
    return "";
  }
}

/** A counter row as record_page_visit_stats takes it. */
export interface VisitStatRow {
  page_id: string;
  day: string;
  dimension: VisitDimension;
  value: string;
  views: number;
  visitors: number;
}

/** Distinct values kept per page, day and dimension; the rest count as "(other)". */
const MAX_VALUES_PER_DIMENSION = 100;
/** Bounds the day's memory on a traffic spike; past it, new visitors are not counted. */
const MAX_SEEN_VISITORS = 500_000;
/** Bounds the unflushed rows if the database is down for long. */
const MAX_PENDING_ROWS = 50_000;
const OTHER = "(other)";
const MAX_VALUE_LENGTH = 200;

const BOT_RE =
  /bot\b|bot\/|crawl|spider|slurp|headless|lighthouse|pagespeed|pingdom|uptime|monitor|facebookexternalhit|whatsapp|telegram|preview|curl|wget|python|axios|node-fetch|go-http|java\/|httpclient|okhttp|scrapy|phantom|selenium|puppeteer|playwright/i;

/** Crawlers, link previews, monitors and scripts: not visitors. */
export function isBotUserAgent(userAgent: string): boolean {
  return !userAgent || BOT_RE.test(userAgent);
}

/** "mobile" | "tablet" | "desktop" from the user agent (and touch, for iPads). */
export function deviceOf(userAgent: string, touch = false): string {
  if (/iPad|Tablet|PlayBook|Silk|Android(?!.*Mobile)/i.test(userAgent)) return "tablet";
  if (/Mobi|iPhone|iPod|Android|Windows Phone/i.test(userAgent)) return "mobile";
  if (touch && /Macintosh/i.test(userAgent)) return "tablet";
  return "desktop";
}

/** The browser family. In-app browsers come first: festival links are opened from Instagram. */
export function browserOf(userAgent: string): string {
  if (/Instagram/i.test(userAgent)) return "Instagram";
  if (/FBAN|FBAV|FB_IAB/i.test(userAgent)) return "Facebook";
  if (/TikTok|musical_ly|BytedanceWebview/i.test(userAgent)) return "TikTok";
  if (/Edg(e|A|iOS)?\//i.test(userAgent)) return "Edge";
  if (/OPR\/|Opera/i.test(userAgent)) return "Opera";
  if (/SamsungBrowser/i.test(userAgent)) return "Samsung Internet";
  if (/Firefox|FxiOS/i.test(userAgent)) return "Firefox";
  if (/Chrome|CriOS|Chromium/i.test(userAgent)) return "Chrome";
  if (/Safari/i.test(userAgent)) return "Safari";
  return "Other";
}

/** The operating system family. */
export function osOf(userAgent: string, touch = false): string {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "iOS";
  if (/Android/i.test(userAgent)) return "Android";
  if (/CrOS/i.test(userAgent)) return "ChromeOS";
  if (/Windows/i.test(userAgent)) return "Windows";
  if (/Macintosh|Mac OS X/i.test(userAgent)) return touch ? "iOS" : "macOS";
  if (/Linux/i.test(userAgent)) return "Linux";
  return "Other";
}

/** A site path as a stable row value: no query or hash, no trailing slash, bounded. */
export function normalizePath(path: string): string {
  let p = path.split(/[?#]/)[0] ?? "";
  if (!p.startsWith("/")) p = "/" + p;
  p = p.replace(/\/{2,}/g, "/");
  if (p.length > 1) p = p.replace(/\/+$/, "");
  return p.slice(0, MAX_VALUE_LENGTH) || "/";
}

/**
 * Where a visit came from: the referrer's host without "www." ("" = typed in, a bookmark
 * or an app that hides it). Links from the site itself are not a source.
 */
export function referrerHost(referrer: string | undefined, siteHost?: string): string {
  if (!referrer) return "";
  try {
    const url = new URL(referrer);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    const host = url.hostname.toLowerCase().replace(/^www\./, "").slice(0, MAX_VALUE_LENGTH);
    if (siteHost && host === siteHost.toLowerCase().replace(/^www\./, "")) return "";
    return host;
  } catch {
    return "";
  }
}

/** "es-ES" → "es"; anything that is not a language tag → "". */
export function languageOf(language: string | undefined): string {
  const primary = (language ?? "").split(/[-_]/)[0]?.toLowerCase() ?? "";
  return /^[a-z]{2,3}$/.test(primary) ? primary : "";
}

/** Cloudflare's country code; "XX" (unknown) and "T1" (Tor) become "". */
export function countryOf(country: string | undefined): string {
  const code = (country ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) && code !== "XX" && code !== "T1" ? code : "";
}

/** The UTC calendar day of `now`, as YYYY-MM-DD. */
function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

export type RecordRows = (rows: VisitStatRow[]) => Promise<void>;

/**
 * The in-memory collector. One per stats process (index.ts); tests build their own with a
 * fake clock and writer.
 */
export class VisitStatsCollector {
  private day = "";
  private salt = randomBytes(32);
  private readonly seen = new Set<string>();
  private readonly values = new Map<string, Set<string>>();
  private pending = new Map<string, VisitStatRow>();
  private flushing: Promise<void> | null = null;

  constructor(
    private readonly record: RecordRows,
    private readonly now: () => number = Date.now,
  ) {}

  /** Counts one page view. Returns false when it was dropped (a bot). */
  add(hit: VisitHit): boolean {
    if (isBotUserAgent(hit.userAgent)) return false;
    const day = this.rollDay();
    const visitor = this.visitorOf(hit.pageId, hit.ip, hit.userAgent);

    const dims: Array<[VisitDimension, string]> = [
      ["total", ""],
      ["path", normalizePath(hit.path)],
      ["country", countryOf(hit.country)],
      ["device", deviceOf(hit.userAgent, hit.touch)],
      ["browser", browserOf(hit.userAgent)],
      ["os", osOf(hit.userAgent, hit.touch)],
      ["language", languageOf(hit.language)],
    ];
    // Where a visit came from only means something on its first page.
    if (hit.landing) {
      dims.push(["referrer", referrerHost(hit.referrer)]);
      if (hit.source) dims.push(["source", hit.source.trim().toLowerCase().slice(0, MAX_VALUE_LENGTH)]);
    }

    for (const [dimension, raw] of dims) this.count(hit.pageId, day, visitor, dimension, raw);
    return true;
  }

  /**
   * Counts one tap on a link that leaves the site (dimension "click": `views` = taps,
   * `visitors` = distinct people that day). It is not a page view, so nothing else moves.
   * Returns false when it was dropped (a bot or a target that is not an http(s) link).
   */
  addClick(hit: ClickHit): boolean {
    if (isBotUserAgent(hit.userAgent)) return false;
    const target = clickTarget(hit.target);
    if (!target) return false;
    const day = this.rollDay();
    this.count(hit.pageId, day, this.visitorOf(hit.pageId, hit.ip, hit.userAgent), "click", target);
    return true;
  }

  /** The day's anonymous visitor id: a salted hash of page, IP and user agent. */
  private visitorOf(pageId: string, ip: string, userAgent: string): string {
    return createHash("sha256")
      .update(this.salt)
      .update(pageId)
      .update("\0")
      .update(ip)
      .update("\0")
      .update(userAgent)
      .digest("base64url")
      .slice(0, 22);
  }

  /** Adds one view (and, once per visitor, one visitor) to a page/day/dimension/value row. */
  private count(pageId: string, day: string, visitor: string, dimension: VisitDimension, raw: string): void {
    const value = this.capValue(pageId, day, dimension, raw);
    const key = `${pageId}|${day}|${dimension}|${value}`;
    let row = this.pending.get(key);
    if (!row) {
      if (this.pending.size >= MAX_PENDING_ROWS) return;
      row = { page_id: pageId, day, dimension, value, views: 0, visitors: 0 };
      this.pending.set(key, row);
    }
    row.views += 1;
    const seenKey = `${visitor}|${dimension}|${value}`;
    if (!this.seen.has(seenKey) && this.seen.size < MAX_SEEN_VISITORS) {
      this.seen.add(seenKey);
      row.visitors += 1;
    }
  }

  /** Writes what has been counted so far. Rows that fail to write are kept for the next flush. */
  flush(): Promise<void> {
    if (this.flushing) return this.flushing;
    if (this.pending.size === 0) return Promise.resolve();
    const batch = this.pending;
    this.pending = new Map();
    this.flushing = this.record([...batch.values()])
      .catch((err: unknown) => {
        getLogger().warn({ err, rows: batch.size }, "visit stats flush failed; retrying on the next flush");
        for (const [key, row] of batch) {
          const current = this.pending.get(key);
          if (current) {
            current.views += row.views;
            current.visitors += row.visitors;
          } else if (this.pending.size < MAX_PENDING_ROWS) {
            this.pending.set(key, row);
          }
        }
      })
      .finally(() => { this.flushing = null; });
    return this.flushing;
  }

  /** Rows waiting for the next flush (tests and logs). */
  get pendingRows(): number {
    return this.pending.size;
  }

  /** A new UTC day forgets yesterday's visitors and salt, so no hash outlives its day. */
  private rollDay(): string {
    const day = utcDay(this.now());
    if (day !== this.day) {
      this.day = day;
      this.salt = randomBytes(32);
      this.seen.clear();
      this.values.clear();
    }
    return day;
  }

  /** Keeps at most {@link MAX_VALUES_PER_DIMENSION} values per page, day and dimension. */
  private capValue(pageId: string, day: string, dimension: VisitDimension, value: string): string {
    if (dimension === "total") return value;
    const key = `${pageId}|${day}|${dimension}`;
    let known = this.values.get(key);
    if (!known) {
      known = new Set();
      this.values.set(key, known);
    }
    if (known.has(value)) return value;
    if (known.size >= MAX_VALUES_PER_DIMENSION) return OTHER;
    known.add(value);
    return value;
  }
}
