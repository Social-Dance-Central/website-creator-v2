/**
 * @file VisitorStatsPanel.tsx
 * @description Analytics tab → Visitors: what the published site's cookieless page-view
 * counter has seen (src/lib/editor/visit-stats.ts). A range picker, four headline
 * numbers, a daily bar chart (hover or focus a day for its numbers) and the top values
 * per dimension (countries, pages, sources, campaigns, devices, browsers, systems,
 * languages) as single-hue bars. Counting is switched on/off by the PanelGroup header
 * switch in SEOPanel; the switch takes effect on the next Publish.
 */

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { queryClient } from "@/lib/query-client";
import { editorQueryKey } from "@/lib/editor/server-state";
import {
  countryFlag,
  displayName,
  fetchVisitStats,
  type VisitStats,
  type VisitStatsCount,
  type VisitStatsDay,
  type VisitStatsDimension,
} from "@/lib/editor/visit-stats";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import type { Page } from "@/types";

type Range = "7" | "30" | "90";

const NUMBER = new Intl.NumberFormat();

export function VisitorStatsPanel({ page }: { page: Page }) {
  const { t, i18n } = useTranslation("editor");
  const [range, setRange] = useState<Range>("30");
  const rangeDays = Number(range);
  const { data, isPending, isError } = useQuery({
    queryKey: editorQueryKey("visit-stats", page.id, range),
    queryFn: () => fetchVisitStats(page.id, rangeDays),
    enabled: !!page.id,
    staleTime: 60_000,
  }, queryClient);

  return (
    <div className="space-y-4">
      {page.visit_stats_enabled === false ? (
        <PanelNote tone="strong">
          {t("Counting is off. Switch it on and publish to start counting visitors again.")}
        </PanelNote>
      ) : (
        <PanelNote>
          {t("Counted on your published site without cookies, so no consent banner is needed. Bots are left out. Updates every minute.")}
        </PanelNote>
      )}

      <ChromeSegmented<Range>
        ariaLabel={t("Time range")}
        value={range}
        onChange={setRange}
        options={[
          { value: "7", label: t("7 days") },
          { value: "30", label: t("30 days") },
          { value: "90", label: t("90 days") },
        ]}
      />

      {isPending ? (
        <PanelNote role="status">{t("Loading visitors…")}</PanelNote>
      ) : isError ? (
        <PanelNote tone="danger" role="alert">{t("Couldn't load the visitor numbers. Try again in a moment.")}</PanelNote>
      ) : data.views === 0 ? (
        <PanelNote role="status">
          {t("No visits in this period yet. Visits are counted on the published site from its next Publish.")}
        </PanelNote>
      ) : (
        <StatsBody stats={data} locale={i18n.language} />
      )}
    </div>
  );
}

function StatsBody({ stats, locale }: { stats: VisitStats; locale: string }) {
  const { t } = useTranslation("editor");
  const pagesPerVisit = stats.visits > 0 ? (stats.views / stats.visits).toFixed(1) : "–";

  const country = (value: string) =>
    value ? `${countryFlag(value)} ${displayName("region", value, locale)}`.trim() : t("Unknown");
  const lists: Array<{ dimension: VisitStatsDimension; title: string; label: (value: string) => string; clicks?: boolean }> = [
    { dimension: "country", title: t("Countries"), label: country },
    { dimension: "path", title: t("Pages"), label: (v) => v },
    // Taps on links that leave the site (e.g. an Instagram button): the count is taps.
    { dimension: "click", title: t("Link clicks"), label: (v) => v, clicks: true },
    { dimension: "referrer", title: t("Sources"), label: (v) => v || t("Direct or unknown") },
    { dimension: "source", title: t("Campaigns (utm_source)"), label: (v) => v },
    { dimension: "device", title: t("Devices"), label: (v) => ({ mobile: t("Mobile"), tablet: t("Tablet"), desktop: t("Desktop") })[v] ?? v },
    { dimension: "browser", title: t("Browsers"), label: (v) => (v === "Other" ? t("Other") : v) },
    { dimension: "os", title: t("Operating systems"), label: (v) => (v === "Other" ? t("Other") : v) },
    { dimension: "language", title: t("Languages"), label: (v) => (v ? displayName("language", v, locale) : t("Unknown")) },
  ];

  return (
    <>
      <dl className="grid grid-cols-2 gap-2">
        <StatTile label={t("Visitors")} value={NUMBER.format(stats.visitors)} />
        <StatTile label={t("Page views")} value={NUMBER.format(stats.views)} />
        <StatTile label={t("Visits")} value={NUMBER.format(stats.visits)} />
        <StatTile label={t("Pages per visit")} value={pagesPerVisit} />
      </dl>
      <PanelNote>{t("Visitors are counted once per day: someone who comes back on two days counts twice.")}</PanelNote>

      <DailyChart days={stats.days} locale={locale} />

      {lists.map(({ dimension, title, label, clicks }) => {
        const items = stats.top[dimension];
        if (!items || items.length === 0) return null;
        return <TopList key={dimension} title={title} items={items} label={label} clicks={clicks} />;
      })}
    </>
  );
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-chrome-line bg-chrome-surface px-3 py-2">
      <dt className="text-[length:var(--chrome-help-size)] text-chrome-ink-3">{label}</dt>
      <dd className="text-[20px] font-semibold tabular-nums leading-tight text-chrome-ink">{value}</dd>
    </div>
  );
}

function formatDay(day: string, locale: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString(locale, {
    weekday: "short", day: "numeric", month: "short", timeZone: "UTC",
  });
}

/** Page views per day, one single-hue bar each; the readout above names the hovered day. */
function DailyChart({ days, locale }: { days: VisitStatsDay[]; locale: string }) {
  const { t } = useTranslation("editor");
  const [active, setActive] = useState<number | null>(null);
  const max = useMemo(() => Math.max(1, ...days.map((d) => d.views)), [days]);
  const shown = active == null ? null : days[active];
  const first = days[0];
  const last = days[days.length - 1];

  return (
    <figure className="space-y-1.5">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-[12.5px] font-semibold text-chrome-ink">{t("Page views per day")}</span>
        <span className="text-[length:var(--chrome-help-size)] tabular-nums text-chrome-ink-2" aria-live="polite">
          {shown
            ? t("{{day}}: {{views}} views · {{visitors}} visitors", {
                day: formatDay(shown.day, locale),
                views: NUMBER.format(shown.views),
                visitors: NUMBER.format(shown.visitors),
              })
            : ""}
        </span>
      </figcaption>
      <div
        className="flex h-24 items-end gap-[2px] border-b border-chrome-line"
        onMouseLeave={() => { setActive(null); }}
      >
        {days.map((d, i) => (
          <button
            key={d.day}
            type="button"
            className="group flex h-full min-w-0 flex-1 items-end focus-visible:outline-none"
            aria-label={t("{{day}}: {{views}} views · {{visitors}} visitors", {
              day: formatDay(d.day, locale),
              views: NUMBER.format(d.views),
              visitors: NUMBER.format(d.visitors),
            })}
            onMouseEnter={() => { setActive(i); }}
            onFocus={() => { setActive(i); }}
            onBlur={() => { setActive(null); }}
          >
            <span
              className={`block w-full rounded-t-[2px] ${active === i ? "bg-chrome-accent-ink" : "bg-chrome-accent"} group-focus-visible:ring-2 group-focus-visible:ring-chrome-accent`}
              style={{ height: d.views > 0 ? `${String(Math.max(4, (d.views / max) * 100))}%` : "0" }}
            />
          </button>
        ))}
      </div>
      {first && last && (
        <div className="flex justify-between text-[length:var(--chrome-help-size)] text-chrome-ink-3">
          <span>{formatDay(first.day, locale)}</span>
          <span>{formatDay(last.day, locale)}</span>
        </div>
      )}
    </figure>
  );
}

/**
 * One dimension's top values: name, a bar relative to the first row, and the visitors —
 * or, for `clicks`, the number of taps (the visitors who tapped show on hover).
 */
function TopList({ title, items, label, clicks = false }: {
  title: string;
  items: VisitStatsCount[];
  label: (value: string) => string;
  clicks?: boolean;
}) {
  const { t } = useTranslation("editor");
  const count = (i: VisitStatsCount) => (clicks ? i.views : i.visitors);
  const max = Math.max(1, ...items.map(count));
  return (
    <section className="space-y-1.5">
      <div className="flex items-baseline justify-between">
        <h4 className="text-[12.5px] font-semibold text-chrome-ink">{title}</h4>
        <span className="text-[length:var(--chrome-help-size)] text-chrome-ink-3">{clicks ? t("Clicks") : t("Visitors")}</span>
      </div>
      <ul className="space-y-1">
        {items.map((item) => {
          const name = item.value === "(other)" ? t("Other") : label(item.value);
          return (
            <li
              key={item.value}
              className="relative overflow-hidden rounded-[4px]"
              title={clicks ? t("{{name}} · {{people}} people", { name, people: item.visitors }) : name}
            >
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 bg-chrome-accent-bg"
                style={{ width: `${String((count(item) / max) * 100)}%` }}
              />
              <span className="relative flex items-center justify-between gap-2 px-2 py-1 text-[12px]">
                <span className="min-w-0 truncate text-chrome-ink">{name}</span>
                <span className="shrink-0 tabular-nums text-chrome-ink-2">{NUMBER.format(count(item))}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
