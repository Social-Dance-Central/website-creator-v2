/**
 * @file visit-stats-demo.ts
 * @description DEV-ONLY: `/dev/editor?tab=analytics&stats=1` seeds the Analytics →
 * Visitors panel with made-up visitor statistics (no backend in the harness), for each
 * of its 7/30/90-day ranges. Fictional numbers only.
 */
import { queryClient } from "@/lib/query-client";
import { editorQueryKey } from "@/lib/editor/server-state";
import { shapeVisitStats, utcDayBefore } from "@/lib/editor/visit-stats";

const TOP = {
  country: [["ES", 410], ["GB", 160], ["FR", 95], ["PT", 60], ["DE", 41], ["IT", 33], ["US", 18], ["", 9]],
  path: [["/", 620], ["/workshops", 340], ["/tickets", 210], ["/artists", 150], ["/venue", 80]],
  referrer: [["", 300], ["instagram.com", 260], ["google.com", 120], ["facebook.com", 64], ["whatsapp.com", 30]],
  source: [["ig_story", 140], ["newsletter", 45]],
  device: [["mobile", 650], ["desktop", 150], ["tablet", 26]],
  browser: [["Safari", 300], ["Chrome", 260], ["Instagram", 180], ["Firefox", 30], ["Samsung Internet", 20]],
  os: [["iOS", 420], ["Android", 260], ["Windows", 80], ["macOS", 66]],
  language: [["es", 430], ["en", 260], ["fr", 80], ["pt", 40]],
} as const;

export function seedVisitStatsDemo(pageId: string): void {
  if (new URLSearchParams(window.location.search).get("stats") == null) return;
  const now = new Date();
  for (const range of [7, 30, 90]) {
    const days = Array.from({ length: range }, (_, i) => {
      const back = range - 1 - i;
      const weekend = new Date(`${utcDayBefore(now, back)}T00:00:00Z`).getUTCDay() % 6 === 0;
      const views = Math.round((weekend ? 120 : 60) + 40 * Math.sin(back / 3));
      return { day: utcDayBefore(now, back), views, visitors: Math.round(views * 0.45) };
    });
    const scale = range / 30;
    const top = Object.fromEntries(Object.entries(TOP).map(([dimension, rows]) => [
      dimension,
      rows.map(([value, visitors]) => ({ value, visitors: Math.round(visitors * scale), views: Math.round(visitors * scale * 2.1) })),
    ]));
    const visits = Math.round(days.reduce((sum, d) => sum + d.views, 0) / 2.3);
    queryClient.setQueryData(
      editorQueryKey("visit-stats", pageId, String(range)),
      shapeVisitStats({ days, visits, top }, range, now),
    );
  }
}
