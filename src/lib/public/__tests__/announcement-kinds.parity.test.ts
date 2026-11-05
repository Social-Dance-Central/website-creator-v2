// @vitest-environment node
/**
 * The announcement types (schema 10) are written in three places that cannot import each
 * other: the shared list (`@shared/announcement-kinds`, used by the editor composer, the
 * app and the export), the festival project's CHECK in the latest supabase-app migration
 * that defines it, and the app's ui-strings (which must BE the shared label tables, so
 * the inbox reads like the push prefix). A one-sided change fails here.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ANNOUNCEMENT_KINDS,
  ANNOUNCEMENT_KIND_LABELS,
  DEFAULT_ANNOUNCEMENT_KIND,
  announcementKind,
  announcementKindLabel,
  pushKindPrefixes,
} from "@shared/announcement-kinds";
import { t } from "../ui-strings";

const migrations = join(process.cwd(), "supabase-app", "migrations");
const NOTIFICATION_LANGUAGES = ["en", "es", "ca", "fr", "de", "it", "pt", "nl"];

/** The `kind in (...)` list of the last migration that (re)defines announcements_kind_check. */
function sqlKinds(): string[] {
  const files = readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort();
  let found: string[] | null = null;
  for (const file of files) {
    const sql = readFileSync(join(migrations, file), "utf8");
    const match = /add constraint announcements_kind_check check \(kind in \(([^)]*)\)\)/i.exec(sql);
    if (match?.[1]) found = [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1] ?? "");
  }
  if (!found) throw new Error("no migration defines announcements_kind_check");
  return found;
}

describe("announcement kinds parity", () => {
  it("the shared list equals the festival project's CHECK, and the column defaults to the shared default", () => {
    expect(sqlKinds()).toEqual([...ANNOUNCEMENT_KINDS]);
    const sql = readdirSync(migrations).sort().map((f) => readFileSync(join(migrations, f), "utf8")).join("\n");
    expect(sql).toContain(`add column if not exists kind text not null default '${DEFAULT_ANNOUNCEMENT_KIND}'`);
  });

  it("the app's ui-strings are the shared label tables, in every Notifications language", () => {
    const keys = { info: "notifyKindInfo", schedule: "notifyKindSchedule", urgent: "notifyKindUrgent" } as const;
    for (const kind of ANNOUNCEMENT_KINDS) {
      expect(Object.keys(ANNOUNCEMENT_KIND_LABELS[kind]).sort()).toEqual([...NOTIFICATION_LANGUAGES].sort());
      for (const lang of [...NOTIFICATION_LANGUAGES, "pt-BR", "ja"]) {
        expect(t(keys[kind], lang)).toBe(announcementKindLabel(kind, lang));
      }
    }
  });

  it("reads anything unknown as info and prefixes every push type but info", () => {
    expect(announcementKind(undefined)).toBe("info");
    expect(announcementKind("party")).toBe("info");
    expect(announcementKind("__proto__")).toBe("info");
    expect(announcementKind("urgent")).toBe("urgent");
    expect(pushKindPrefixes("es")).toEqual({ schedule: "Cambio de horario", urgent: "Urgente" });
    expect(pushKindPrefixes("pt-BR")).toEqual({ schedule: "Mudança de horário", urgent: "Urgente" });
    expect(pushKindPrefixes(undefined)).toEqual({ schedule: "Schedule change", urgent: "Urgent" });
  });

  it("the server.js send path and the clients only ever pass the known kinds on", () => {
    const push = readFileSync(join(process.cwd(), "server/worker/templates/server/push.mjs"), "utf8");
    expect(push).toContain('const ANNOUNCEMENT_COLUMNS = "id,title,body,url,publish_at,kind";');
    expect(push).toContain('if (announcement.kind === "schedule" || announcement.kind === "urgent") message.kind = announcement.kind;');
    expect(ANNOUNCEMENT_KINDS.filter((k) => k !== DEFAULT_ANNOUNCEMENT_KIND)).toEqual(["schedule", "urgent"]);
  });
});
