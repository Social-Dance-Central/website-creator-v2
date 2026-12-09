/**
 * @file ClassScheduleEditor.tsx
 * @description Editor of the Weekly classes section: where the classes come from (typed here,
 * or the school's Bueno account), the school's number or link with a live check that Bueno
 * answers for it, the list of typed classes, and the filters switch.
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { CalendarClock } from "lucide-react";
import { fetchBuenoClasses, mondayOf, parseBuenoSchoolId } from "@shared/bueno-classes";
import { isRecord } from "@shared/record";
import { addDays } from "@shared/session-reminders";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { InlineTitleInput } from "@/components/editor/shared/InlineTitleInput";
import { PanelDivision } from "@/components/editor/shared/PanelDivision";
import type { ContentOf } from "@/lib/public/section-fields";
import type { EditorProps } from "./section-editor-props";

type WeeklyClass = NonNullable<ContentOf<"class_schedule">["classes"]>[number];

/** Wait for a pause in typing before asking Bueno. */
const CHECK_DELAY_MS = 600;

type Check = { schoolId: string; count: number | null } | null;

/** How many classes Bueno has for this school in the next two weeks; `count` null = no answer for it. */
function useBuenoCheck(schoolId: string | null): Check {
  const [check, setCheck] = useState<Check>(null);
  useEffect(() => {
    if (schoolId === null) return;
    const abort = new AbortController();
    const timer = window.setTimeout(() => {
      const from = mondayOf(new Date().toISOString().slice(0, 10));
      fetchBuenoClasses(schoolId, from, addDays(from, 13), abort.signal)
        .then((classes) => { setCheck({ schoolId, count: classes.length }); })
        .catch(() => { if (!abort.signal.aborted) setCheck({ schoolId, count: null }); });
    }, CHECK_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [schoolId]);
  return check?.schoolId === schoolId ? check : null;
}

export default function ClassScheduleEditor({ sectionId, content, onContentChange }: EditorProps<"class_schedule">) {
  const { t } = useTranslation("editor");
  const source = content.class_source === "bueno" ? "bueno" : "manual";
  const school = typeof content.bueno_school_id === "string" ? content.bueno_school_id : "";
  const schoolId = source === "bueno" ? parseBuenoSchoolId(school) : null;
  const check = useBuenoCheck(schoolId);
  const classes = (Array.isArray(content.classes) ? (content.classes as unknown[]) : [])
    .filter((c): c is Record<string, unknown> & { id: string } => isRecord(c) && typeof c.id === "string") as WeeklyClass[];

  const save = (next: WeeklyClass[]) => { onContentChange({ classes: next }); };
  const patch = (id: string, updates: Partial<WeeklyClass>) => {
    save(classes.map((c) => (c.id === id ? { ...c, ...updates } : c)));
  };
  const add = () => {
    // Schools add a day's classes in a row: start from the last one's day, place and style.
    const last = classes.at(-1);
    save([...classes, {
      id: crypto.randomUUID(),
      weekday: last?.weekday ?? 1,
      start: last?.end || "19:00",
      end: "",
      title: "",
      style: last?.style ?? "",
      venue: last?.venue ?? "",
      room: last?.room ?? "",
    }]);
  };
  const reorder = (from: number, to: number) => {
    const next = [...classes];
    const [moved] = next.splice(from, 1);
    if (moved) next.splice(to, 0, moved);
    save(next);
  };

  const DAYS = [t("Monday"), t("Tuesday"), t("Wednesday"), t("Thursday"), t("Friday"), t("Saturday"), t("Sunday")];

  const schoolHelp = !school.trim()
    ? t("Open your schedule on bueno.nu and paste its link here, for example https://www.bueno.nu/webshop/school/123/schedule")
    : schoolId === null
      ? t("This is not a Bueno school link or number.")
      : check === null
        ? t("Checking with Bueno…")
        : check.count === null
          ? t("Bueno did not answer for school {{id}}. Check the link.", { id: schoolId })
          : t("Connected to school {{id}}. Classes in these two weeks: {{n}}.", { id: schoolId, n: check.count });

  const textField = (item: WeeklyClass, key: "style" | "level" | "type" | "teachers" | "venue" | "room" | "url", label: string, placeholder: string) => (
    <FieldRow label={label} htmlFor={`${sectionId}-${item.id}-${key}`}>
      <Input
        id={`${sectionId}-${item.id}-${key}`}
        value={item[key] ?? ""}
        placeholder={placeholder}
        onChange={(e) => { patch(item.id, { [key]: e.target.value }); }}
      />
    </FieldRow>
  );

  return (
    <div>
      <PanelDivision title={t("Timetable")} defaultOpen>
        <FieldRow label={t("Classes come from")}>
          <ChromeSegmented
            ariaLabel={t("Classes come from")}
            value={source}
            onChange={(value) => { onContentChange({ class_source: value }); }}
            options={[
              { value: "manual", label: t("Typed here") },
              { value: "bueno", label: "Bueno" },
            ]}
          />
        </FieldRow>
        {source === "bueno" && (
          <FieldRow label={t("Bueno school link or number")} htmlFor={`${sectionId}-bueno`} help={schoolHelp}>
            <Input
              id={`${sectionId}-bueno`}
              value={school}
              placeholder="https://www.bueno.nu/webshop/school/123/schedule"
              onChange={(e) => { onContentChange({ bueno_school_id: e.target.value }); }}
            />
          </FieldRow>
        )}
        <ChromeSwitchRow
          label={t("Show filters")}
          help={t("Style, level, day, location, teacher and type. A filter with a single choice is hidden.")}
          checked={content.class_show_filters !== false}
          onChange={(checked) => { onContentChange({ class_show_filters: checked }); }}
        />
      </PanelDivision>

      {source === "manual" && (
        <PanelDivision title={t("Classes")} summary={classes.length > 0 ? String(classes.length) : undefined} defaultOpen>
          <ChromeItemList
            items={classes}
            getKey={(c) => c.id}
            onReorder={reorder}
            onAdd={add}
            addLabel={t("Add class")}
            emptyLabel={t("No classes yet")}
            renderItem={(c, index) => ({
              icon: <CalendarClock />,
              label: c.title?.trim() || t("Class {{n}}", { n: index + 1 }),
              onDelete: () => { save(classes.filter((other) => other.id !== c.id)); },
              name: (
                <InlineTitleInput
                  value={c.title ?? ""}
                  onChange={(e) => { patch(c.id, { title: e.target.value }); }}
                  placeholder={t("Class name (e.g. Bachata Beginners 1)")}
                  aria-label={t("Class {{n}} name", { n: index + 1 })}
                />
              ),
              control: (
                <div className="space-y-2">
                  <FieldRow label={t("Day")}>
                    <Select value={String(c.weekday ?? 1)} onValueChange={(value) => { patch(c.id, { weekday: Number(value) }); }}>
                      <SelectTrigger aria-label={t("Day")} className="w-full">
                        <SelectValue>{() => DAYS[(c.weekday ?? 1) - 1]}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {DAYS.map((day, i) => <SelectItem key={day} value={String(i + 1)}>{day}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </FieldRow>
                  <div className="grid grid-cols-2 gap-2">
                    <FieldRow label={t("Starts")} htmlFor={`${sectionId}-${c.id}-start`}>
                      <Input id={`${sectionId}-${c.id}-start`} type="time" value={c.start ?? ""} onChange={(e) => { patch(c.id, { start: e.target.value }); }} />
                    </FieldRow>
                    <FieldRow label={t("Ends")} htmlFor={`${sectionId}-${c.id}-end`}>
                      <Input id={`${sectionId}-${c.id}-end`} type="time" value={c.end ?? ""} onChange={(e) => { patch(c.id, { end: e.target.value }); }} />
                    </FieldRow>
                  </div>
                  {textField(c, "style", t("Style"), t("Bachata"))}
                  {textField(c, "level", t("Level"), t("Beginners"))}
                  {textField(c, "type", t("Type"), t("Six-week course"))}
                  {textField(c, "teachers", t("Teachers"), t("Ana, Leo"))}
                  {textField(c, "venue", t("Location"), t("Main studio"))}
                  {textField(c, "room", t("Room"), t("Room 1"))}
                  {textField(c, "url", t("Booking link"), "https://…")}
                  <FieldRow label={t("Description")} htmlFor={`${sectionId}-${c.id}-description`}>
                    <Textarea
                      id={`${sectionId}-${c.id}-description`}
                      rows={3}
                      value={c.description ?? ""}
                      onChange={(e) => { patch(c.id, { description: e.target.value }); }}
                    />
                  </FieldRow>
                </div>
              ),
            })}
          />
        </PanelDivision>
      )}
    </div>
  );
}
