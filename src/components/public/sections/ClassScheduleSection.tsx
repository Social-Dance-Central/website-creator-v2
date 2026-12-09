/**
 * @file ClassScheduleSection.tsx
 * @description Weekly classes: a school's timetable as one list per weekday (time, class,
 * type, place, teachers, Book), with filter dropdowns whose choice is kept in the address
 * bar so a filtered timetable can be shared. Two sources: classes typed in the editor, which
 * repeat every week, or the school's Bueno account, which has dates, so the visitor can step
 * from week to week. Booking always happens at the class's own link.
 *
 * Prerender-safe: the first render knows neither today nor the address. It shows the first
 * week baked at publish; the current week, the filters and the live data follow after mount.
 * Widths are container queries: the list folds into cards in a narrow column, not only on a
 * phone. Export-safe.
 */
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { buenoScheduleUrl, mondayOf, parseBuenoSchoolId, type ClassItem } from "@shared/bueno-classes";
import { fillPlaceholders } from "@shared/localized";
import { addDays, zonedIsoDate } from "@shared/session-reminders";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { ThemedSelect } from "@/components/public/ThemedSelect";
import { useBuenoWeek, useSchoolTimeZone } from "@/hooks/public/use-bueno-week";
import {
  CLASS_FACETS,
  facetOptions,
  filterClasses,
  groupByDay,
  readClassSnapshot,
  readFilterParams,
  readManualClasses,
  writeFilterParams,
  type ClassFacet,
  type ClassFilters,
} from "@/lib/public/class-schedule";
import { classTypeLabel, clt } from "@/lib/public/ui-strings-classes";
import { cn } from "@/lib/utils";

interface ClassScheduleSectionProps {
  sectionId: string;
  /** "bueno", or anything else for the classes typed in the editor. */
  source?: string;
  /** The school's number on Bueno, or any of its bueno.nu links. */
  buenoSchool?: string;
  /** Raw stored rows of the classes typed in the editor. */
  classes?: unknown[];
  showFilters?: boolean;
  /** The weeks baked at publish. */
  snapshot?: unknown;
  /** Before this timetable's names in the address bar (`classParamPrefix`). */
  paramPrefix?: string;
  /** Editor preview: the address bar is the editor's, so it is neither read nor written. */
  isPreview?: boolean;
}

/** How far ahead a visitor can step. */
const MAX_WEEKS_AHEAD = 26;

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)";

/** A date in the page language; `options` pick its parts. Dates are calendar days, so always UTC. */
function formatDate(date: string, lang: string, options: Intl.DateTimeFormatOptions): string {
  const day = new Date(`${date}T00:00:00Z`);
  // Plain "en" is US English ("December 7"); these schools write the day first.
  return new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang, { ...options, timeZone: "UTC" }).format(day);
}

/** 5 January 2026 was a Monday: any date with this weekday gives its name. */
const weekdayName = (weekday: number, lang: string) =>
  formatDate(addDays("2026-01-05", weekday - 1), lang, { weekday: "long" });

const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

function ClassRow({ item, idStem, now, lang }: { item: ClassItem; idStem: string; now: string | null; lang: string }) {
  const [open, setOpen] = useState(false);
  const type = classTypeLabel(item.type, lang);
  const venue = [item.venue, item.room].filter(Boolean).join(", ") || item.city;
  const started = item.date !== undefined && now !== null && `${item.date}T${item.start}` <= now;
  const detailsId = `${idStem}-details`;
  const muted = "text-sm text-foreground/85";
  return (
    <li className={cn("border-t border-foreground/15 py-3 first:border-t-0", started && "opacity-75")}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 @3xl:grid-cols-[7rem_minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1.6fr)_7rem]">
        <p className="col-start-1 font-semibold tabular-nums">
          <time dateTime={item.date ? `${item.date}T${item.start}` : item.start}>{item.start}</time>
          {item.end && <>–<time dateTime={item.date ? `${item.date}T${item.end}` : item.end}>{item.end}</time></>}
        </p>
        <div className="col-start-1 min-w-0 @3xl:col-start-2">
          {item.description ? (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={detailsId}
              onClick={() => { setOpen(!open); }}
              className={cn("inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded text-left font-bold", FOCUS)}
            >
              <span className={cn(item.cancelled && "line-through")}>{item.title}</span>
              <ChevronDown aria-hidden className={cn("h-4 w-4 shrink-0 opacity-70 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
            </button>
          ) : (
            <p className={cn("font-bold", item.cancelled && "line-through")}>{item.title}</p>
          )}
        </div>
        <p className={cn("col-start-1 empty:hidden @3xl:col-start-3 @3xl:empty:block", muted)}>{type}</p>
        <p className={cn("col-start-1 empty:hidden @3xl:col-start-4 @3xl:empty:block", muted)}>{venue}</p>
        <p className={cn("col-start-1 empty:hidden @3xl:col-start-5 @3xl:empty:block", muted)}>{item.teachers.join(" & ")}</p>
        <div className="col-start-2 row-span-full row-start-1 self-center justify-self-end @3xl:col-start-6">
          {item.cancelled ? (
            <span className="text-sm font-semibold">{clt("cancelled", lang)}</span>
          ) : item.url && !started ? (
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${clt("book", lang)}: ${item.title}, ${weekdayName(item.weekday, lang)} ${item.start}`}
              className={cn("inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90", FOCUS)}
            >
              {clt("book", lang)}
            </a>
          ) : null}
        </div>
      </div>
      {item.description && (
        <p id={detailsId} hidden={!open} className="mt-2 max-w-prose whitespace-pre-line text-sm leading-relaxed text-foreground/85 @3xl:ml-32">
          {item.description}
        </p>
      )}
    </li>
  );
}

export default function ClassScheduleSection({
  sectionId,
  source,
  buenoSchool,
  classes: rows,
  showFilters = true,
  snapshot: rawSnapshot,
  paramPrefix = "",
  isPreview = false,
}: ClassScheduleSectionProps) {
  const lang = usePublicLanguageCode();
  const isBueno = source === "bueno";
  const schoolId = isBueno ? parseBuenoSchoolId(buenoSchool) : null;
  const snapshot = useMemo(() => readClassSnapshot(rawSnapshot, schoolId), [rawSnapshot, schoolId]);
  const manual = useMemo(() => readManualClasses(rows), [rows]);
  const timeZone = useSchoolTimeZone(schoolId, snapshot?.timeZone ?? "");

  /** `YYYY-MM-DDTHH:MM` at the school, or the visitor's while its zone is unknown; null until mounted. */
  const [now, setNow] = useState<string | null>(null);
  /** The week asked for, by the address or the buttons; null = this week. */
  const [picked, setPicked] = useState<string | null>(null);
  const [filters, setFilters] = useState<ClassFilters>({});

  useEffect(() => {
    const zone = timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    const at = new Date();
    const today = zonedIsoDate(at, zone);
    setNow(`${today}T${at.toLocaleTimeString("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit" })}`);
  }, [timeZone]);

  useEffect(() => {
    if (isPreview) return;
    const asked = new URLSearchParams(window.location.search).get(`${paramPrefix}week`);
    const isMonday = asked !== null && /^\d{4}-\d{2}-\d{2}$/.test(asked) && addDays(asked, 0) === asked && mondayOf(asked) === asked;
    setPicked(isMonday ? asked : null);
    setFilters(readFilterParams(window.location.search, paramPrefix));
  }, [isPreview, paramPrefix]);

  const thisWeek = now === null ? null : mondayOf(now.slice(0, 10));
  // The week on screen. A past week (an old shared link) opens this one.
  const inRange = picked !== null && thisWeek !== null && picked >= thisWeek && picked <= addDays(thisWeek, 7 * MAX_WEEKS_AHEAD);
  const monday = inRange ? picked : thisWeek;
  const week = useBuenoWeek(schoolId, monday, snapshot);

  const show = (nextFilters: ClassFilters, nextMonday: string | null) => {
    setFilters(nextFilters);
    setPicked(nextMonday);
    if (isPreview) return;
    const search = writeFilterParams(window.location.search, nextFilters, isBueno && nextMonday !== thisWeek ? nextMonday : null, paramPrefix);
    // Same history entry: Back leaves the page instead of undoing filters one by one.
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${search}${window.location.hash}`);
  };

  const all = isBueno ? week.classes : manual;
  const active = showFilters ? filters : {};
  const filtering = CLASS_FACETS.some((facet) => active[facet]);
  const shown = filterClasses(all, active);

  if (isBueno ? schoolId === null : manual.length === 0) {
    return <p className="text-foreground/75">{clt("setUp", lang)}</p>;
  }

  const optionLabel = (facet: ClassFacet, value: string) =>
    facet === "day" ? capitalize(weekdayName(Number(value), lang)) : facet === "type" ? classTypeLabel(value, lang) : value;
  const dropdowns = showFilters
    ? CLASS_FACETS
      .map((facet) => ({ facet, options: facetOptions(all, facet, active[facet]) }))
      // One choice filters nothing.
      .filter(({ facet, options }) => options.length > 1 || active[facet])
    : [];

  const weekStart = monday ?? snapshot?.from ?? null;
  const stepTo = (weeks: number) => { if (monday !== null) show(filters, addDays(monday, weeks * 7)); };
  const canGoBack = monday !== null && thisWeek !== null && monday > thisWeek;
  const canGoOn = monday !== null && thisWeek !== null && monday < addDays(thisWeek, 7 * MAX_WEEKS_AHEAD);
  const step = cn("inline-flex min-h-11 items-center gap-1 rounded-lg border border-foreground/25 px-3 text-sm font-semibold transition-colors hover:bg-foreground/5 disabled:cursor-default disabled:opacity-40", FOCUS);

  return (
    <div data-class-schedule className="@container w-full text-left text-foreground">
      {isBueno && weekStart !== null && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <button type="button" className={step} disabled={!canGoBack} aria-label={clt("previousWeek", lang)} onClick={() => { stepTo(-1); }}>
            <ChevronLeft aria-hidden className="h-4 w-4" />
            <span className="hidden @lg:inline">{clt("previousWeek", lang)}</span>
          </button>
          <p aria-live="polite" className="text-lg font-bold">
            {fillPlaceholders(clt("weekOf", lang), { date: formatDate(weekStart, lang, { day: "numeric", month: "long" }) })}
          </p>
          <button type="button" className={step} disabled={!canGoOn} aria-label={clt("nextWeek", lang)} onClick={() => { stepTo(1); }}>
            <span className="hidden @lg:inline">{clt("nextWeek", lang)}</span>
            <ChevronRight aria-hidden className="h-4 w-4" />
          </button>
        </div>
      )}

      {dropdowns.length > 0 && (
        <div className="mb-6 flex flex-wrap items-end gap-3">
          {dropdowns.map(({ facet, options }) => {
            const id = `${sectionId}-${facet}`;
            return (
              <div key={facet} className="min-w-32 flex-1">
                <label htmlFor={id} className="mb-1 block text-sm font-medium">{clt(facet, lang)}</label>
                <ThemedSelect
                  id={id}
                  value={active[facet] ?? ""}
                  onChange={(value) => { show({ ...filters, [facet]: value || undefined }, monday); }}
                  options={[
                    { value: "", label: clt("all", lang) },
                    ...options.map((value) => ({ value, label: optionLabel(facet, value) })),
                  ]}
                  className={cn("h-11 border-foreground/25 bg-transparent", active[facet] && "border-foreground font-semibold")}
                />
              </div>
            );
          })}
          {filtering && (
            <button type="button" className={step} onClick={() => { show({}, monday); }}>{clt("clear", lang)}</button>
          )}
        </div>
      )}

      {shown.length > 0 ? groupByDay(shown).map((day) => (
        <section key={day.weekday} className="mb-8 last:mb-0" aria-labelledby={`${sectionId}-day-${String(day.weekday)}`}>
          <h3 id={`${sectionId}-day-${String(day.weekday)}`} className="border-b-2 border-primary pb-2 text-xl font-bold">
            {capitalize(day.date
              ? formatDate(day.date, lang, { weekday: "long", day: "numeric", month: "long" })
              : weekdayName(day.weekday, lang))}
          </h3>
          <ul>
            {day.classes.map((item) => (
              <ClassRow key={item.id} item={item} idStem={`${sectionId}-${item.id}`} now={timeZone ? now : null} lang={lang} />
            ))}
          </ul>
        </section>
      )) : (
        <div role="status" className="py-6 text-center">
          <p>{clt(week.status === "loading" && isBueno ? "loading" : week.status === "error" && isBueno ? "loadError" : filtering ? "noMatch" : "noClasses", lang)}</p>
          {isBueno && schoolId !== null && week.status === "error" && (
            <a href={buenoScheduleUrl(schoolId)} target="_blank" rel="noopener noreferrer" className={cn("mt-2 inline-block font-semibold underline underline-offset-4", FOCUS)}>
              {clt("openSchedule", lang)}
            </a>
          )}
        </div>
      )}
    </div>
  );
}
