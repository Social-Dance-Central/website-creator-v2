/**
 * @file visit-stats.ts
 * @description Reads a published site's visitor statistics for the editor's Analytics tab
 * (VisitorStatsPanel). The counters come from the site's cookieless page-view beacon
 * (the stats service, server/stats → `page_visit_stats`); `get_page_visit_stats` returns the
 * daily totals, the visit count and the top values of every dimension in one call, under
 * row-level security (anyone who can open the page). Pure helpers below shape it for
 * display.
 */
import { getSupabaseClient } from "@/lib/supabase/client";

export type VisitStatsDimension =
  "path" | "country" | "referrer" | "source" | "device" | "browser" | "os" | "language" | "click";

export interface VisitStatsCount {
  value: string;
  views: number;
  visitors: number;
}

export interface VisitStatsDay {
  /** YYYY-MM-DD (UTC). */
  day: string;
  views: number;
  visitors: number;
}

export interface VisitStats {
  /** One entry per day of the range, oldest first; days without traffic are zeros. */
  days: VisitStatsDay[];
  views: number;
  /** Daily visitors added up (a visitor who came on two days counts twice). */
  visitors: number;
  /** First views (a visit starts with a page load). */
  visits: number;
  top: Partial<Record<VisitStatsDimension, VisitStatsCount[]>>;
}

/** The UTC day `daysBack` days before `now`, as YYYY-MM-DD. */
export function utcDayBefore(now: Date, daysBack: number): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - daysBack);
  return d.toISOString().slice(0, 10);
}

function toCount(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Shapes the RPC's JSON for the panel: a full run of `rangeDays` days ending today (UTC),
 * missing days as zeros, and numbers as numbers (Postgres sums arrive as strings).
 */
export function shapeVisitStats(raw: unknown, rangeDays: number, now: Date = new Date()): VisitStats {
  const data = (raw ?? {}) as { days?: unknown; visits?: unknown; top?: unknown };
  const byDay = new Map<string, VisitStatsDay>();
  for (const entry of Array.isArray(data.days) ? data.days : []) {
    const e = entry as Record<string, unknown>;
    if (typeof e.day === "string") {
      byDay.set(e.day, { day: e.day, views: toCount(e.views), visitors: toCount(e.visitors) });
    }
  }
  const days: VisitStatsDay[] = [];
  for (let back = rangeDays - 1; back >= 0; back--) {
    const day = utcDayBefore(now, back);
    days.push(byDay.get(day) ?? { day, views: 0, visitors: 0 });
  }

  const top: VisitStats["top"] = {};
  const rawTop = (data.top ?? {}) as Record<string, unknown>;
  for (const [dimension, items] of Object.entries(rawTop)) {
    if (!Array.isArray(items)) continue;
    top[dimension as VisitStatsDimension] = items.map((item) => {
      const i = item as Record<string, unknown>;
      return { value: typeof i.value === "string" ? i.value : "", views: toCount(i.views), visitors: toCount(i.visitors) };
    });
  }

  return {
    days,
    views: days.reduce((sum, d) => sum + d.views, 0),
    visitors: days.reduce((sum, d) => sum + d.visitors, 0),
    visits: toCount(data.visits),
    top,
  };
}

/** The last `rangeDays` days (today included) of the page's visitor statistics. */
export async function fetchVisitStats(pageId: string, rangeDays: number): Promise<VisitStats> {
  const now = new Date();
  const response = await getSupabaseClient().rpc("get_page_visit_stats", {
    p_page_id: pageId,
    p_since: utcDayBefore(now, rangeDays - 1),
  });
  if (response.error) throw new Error(response.error.message);
  return shapeVisitStats(response.data as unknown, rangeDays, now);
}

/** "ES" → "🇪🇸" (regional indicator letters); anything else → "". */
export function countryFlag(code: string): string {
  if (!/^[A-Z]{2}$/.test(code)) return "";
  return String.fromCodePoint(0x1f1e6 + code.charCodeAt(0) - 65, 0x1f1e6 + code.charCodeAt(1) - 65);
}

/** A country or language code in the editor's language ("ES" → "Spain"), else the code. */
export function displayName(type: "region" | "language", code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type }).of(code) ?? code;
  } catch {
    return code;
  }
}
