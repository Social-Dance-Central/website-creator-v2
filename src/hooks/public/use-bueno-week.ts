/**
 * @file use-bueno-week.ts
 * @description One week of a school's timetable for the Weekly classes section: the weeks
 * baked at publish show at once, then the live week from Bueno replaces them. When Bueno
 * cannot be read, a baked week stays on screen; a week that was never baked is an `error`
 * (the section then links to the school's page on Bueno). Export-safe.
 */
import { useEffect, useState } from "react";
import { fetchBuenoClasses, fetchBuenoTimeZone, type ClassItem, type ClassSnapshot } from "@shared/bueno-classes";
import { addDays } from "@shared/session-reminders";
import { classesOfWeek } from "@/lib/public/class-schedule";

const FETCH_TIMEOUT_MS = 10_000;
/** A week already loaded is reused this long when the visitor steps back to it. */
const FRESH_MS = 5 * 60_000;

const loaded = new Map<string, { at: number; classes: ClassItem[] }>();

/** @internal empties the loaded weeks between tests. */
export function clearBuenoWeekCache(): void {
  loaded.clear();
}

export interface BuenoWeek {
  classes: ClassItem[];
  status: "loading" | "ready" | "error";
}

/** `monday` null = not known yet (the prerender and the first client render). */
export function useBuenoWeek(schoolId: string | null, monday: string | null, snapshot: ClassSnapshot | null): BuenoWeek {
  const key = schoolId !== null && monday !== null ? `${schoolId}/${monday}` : null;
  const [live, setLive] = useState<{ key: string; classes: ClassItem[] | null } | null>(null);

  useEffect(() => {
    if (key === null || schoolId === null || monday === null) return;
    const known = loaded.get(key);
    if (known && Date.now() - known.at < FRESH_MS) {
      setLive({ key, classes: known.classes });
      return;
    }
    const abort = new AbortController();
    const timer = window.setTimeout(() => { abort.abort(); }, FETCH_TIMEOUT_MS);
    let current = true;
    fetchBuenoClasses(schoolId, monday, addDays(monday, 6), abort.signal)
      .then((classes) => {
        loaded.set(key, { at: Date.now(), classes });
        if (current) setLive({ key, classes });
      })
      .catch(() => { if (current) setLive({ key, classes: null }); })
      .finally(() => { window.clearTimeout(timer); });
    return () => {
      current = false;
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [key, schoolId, monday]);

  const answer = live !== null && live.key === key ? live : null;
  if (answer?.classes) return { classes: answer.classes, status: "ready" };
  const week = monday ?? snapshot?.from ?? null;
  if (snapshot && week !== null && week >= snapshot.from && week <= snapshot.to) {
    return { classes: classesOfWeek(snapshot.classes, week), status: "ready" };
  }
  return { classes: [], status: answer ? "error" : "loading" };
}

/**
 * The school's time zone: the baked one, else asked from Bueno (the editor preview, or a
 * publish that could not reach Bueno). "" while unknown: the caller must then not decide
 * that a class has started, because the visitor's own clock may be hours off the school's.
 */
export function useSchoolTimeZone(schoolId: string | null, baked: string): string {
  const [asked, setAsked] = useState<{ schoolId: string; timeZone: string } | null>(null);
  useEffect(() => {
    if (schoolId === null || baked !== "") return;
    const abort = new AbortController();
    const timer = window.setTimeout(() => { abort.abort(); }, FETCH_TIMEOUT_MS);
    fetchBuenoTimeZone(schoolId, abort.signal)
      .then((timeZone) => { if (!abort.signal.aborted) setAsked({ schoolId, timeZone }); })
      .catch(() => undefined) // stays unknown
      .finally(() => { window.clearTimeout(timer); });
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [schoolId, baked]);
  return baked || (asked?.schoolId === schoolId ? asked.timeZone : "");
}
