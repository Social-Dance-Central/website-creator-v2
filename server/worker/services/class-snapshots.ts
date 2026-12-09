/**
 * @file class-snapshots.ts
 * @description Publish step of the Weekly classes section: for every visible section that
 * reads from Bueno, bake this week and the next one into the page data (`class_snapshot`).
 * The published HTML then shows real classes before any script runs, search engines can read
 * them, and the page still has something to show when Bueno is down. The visitor's browser
 * loads the live week on top.
 *
 * Never fails a publish: a school that cannot be read is logged and published without a
 * snapshot. The snapshot exists only in the export; it is never saved to the editor's data.
 */
import { addDays, zonedIsoDate } from "../../shared/session-reminders.js";
import {
  fetchBuenoClasses,
  fetchBuenoTimeZone,
  mondayOf,
  parseBuenoSchoolId,
  type ClassSnapshot,
} from "../../shared/bueno-classes.js";
import { isRecord } from "../../shared/record.js";
import { getLogger } from "../../shared/logger.js";

const FETCH_TIMEOUT_MS = 8_000;
/** Baked descriptions are cut here (they ship in the page's script); the live week has them whole. */
const DESCRIPTION_MAX = 300;

function shorten(text: string): string {
  return text.length <= DESCRIPTION_MAX ? text : `${text.slice(0, DESCRIPTION_MAX).replace(/\s+\S*$/, "")}…`;
}

async function snapshotOf(schoolId: string, now: Date): Promise<ClassSnapshot> {
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  // The zone decides which week "this week" is; without it UTC is close enough.
  const timeZone = await fetchBuenoTimeZone(schoolId, signal).catch(() => "");
  const from = mondayOf(zonedIsoDate(now, timeZone || "UTC"));
  const to = addDays(from, 13);
  const classes = await fetchBuenoClasses(schoolId, from, to, signal);
  return { schoolId, from, to, timeZone, classes: classes.map((c) => ({ ...c, description: shorten(c.description) })) };
}

/**
 * `pageData` with a fresh `class_snapshot` on each Bueno-backed section. A snapshot already in
 * the stored content (an imported page) is dropped: only weeks read now are published.
 */
export async function withClassSnapshots(pageData: Record<string, unknown>, now = new Date()): Promise<Record<string, unknown>> {
  if (!Array.isArray(pageData.sections)) return pageData;
  const sections = pageData.sections as unknown[];
  const schoolOf = (section: unknown): string | null =>
    isRecord(section) && section.type === "class_schedule" && section.show !== false
      && isRecord(section.content) && section.content.class_source === "bueno"
      ? parseBuenoSchoolId(section.content.bueno_school_id)
      : null;
  const schools = [...new Set(sections.map(schoolOf).filter((id): id is string => id !== null))];

  const snapshots = new Map<string, ClassSnapshot>();
  await Promise.all(schools.map(async (schoolId) => {
    try {
      snapshots.set(schoolId, await snapshotOf(schoolId, now));
    } catch (err) {
      getLogger().warn({ err, schoolId }, "Bueno timetable not baked; the page loads it in the browser");
    }
  }));
  return {
    ...pageData,
    sections: sections.map((section) => {
      if (!isRecord(section) || section.type !== "class_schedule" || !isRecord(section.content)) return section;
      const content = { ...section.content };
      delete content.class_snapshot;
      const snapshot = snapshots.get(schoolOf(section) ?? "");
      return { ...section, content: snapshot ? { ...content, class_snapshot: snapshot } : content };
    }),
  };
}
