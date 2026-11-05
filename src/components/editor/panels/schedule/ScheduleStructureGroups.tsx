/**
 * @file ScheduleStructureGroups.tsx
 * @description Bodies of the Schedule tab's structure groups — Days, Rooms,
 * Categories and Levels — each a `ChromeItemList` over `useScheduleList` plus its
 * hint. The `PanelGroup` wrappers (title, icon, summary) stay in `SchedulePanel`
 * because `PanelList` reads them from its direct children. Editor-only.
 */
import { CalendarDays, DoorOpen, GraduationCap, Palette } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { InlineTitleInput } from "@/components/editor/shared/InlineTitleInput";
import { ColorField } from "@/components/editor/shared/ColorField";
import { DateBox } from "@/components/editor/shared/DatePair";
import { nextPaletteColor, removeCategoryPatch, removeDayPatch, removeLevelPatch, SCHEDULE_PALETTE, type ScheduleContent } from "@/lib/editor/schedule-editing";
import { useScheduleList, type ScheduleUpdate } from "./use-schedule-list";
import { PanelNote } from "@/components/editor/shared/PanelNote";

interface GroupBodyProps {
  content: ScheduleContent;
  update: ScheduleUpdate;
}

export function DaysGroupBody({ content, update }: GroupBodyProps) {
  const { t } = useTranslation("editor");
  const list = useScheduleList(content.days, "days", update);
  return (
    <>
      <ChromeItemList
        items={content.days}
        getKey={(d, i) => d.id ?? String(i)}
        onReorder={list.reorder}
        onAdd={() => { list.add({ id: crypto.randomUUID(), label: "", date: "" }); }}
        addLabel={t("Add day")}
        emptyLabel={t("No days yet")}
        renderItem={(d, index) => ({
          icon: <CalendarDays />,
          label: d.label || t("Day {{n}}", { n: index + 1 }),
          onDelete: () => { update({ ...removeDayPatch(content, d.id ?? "") }); },
          name: (
            <InlineTitleInput
              value={d.label}
              onChange={(e) => { list.patchAt(index, { label: e.target.value }); }}
              placeholder={t("Day name")}
              aria-label={t("Day {{n}} name", { n: index + 1 })}
            />
          ),
          control: (
            <DateBox
              label={t("Date")}
              value={d.date ?? ""}
              onChange={(date) => { list.patchAt(index, { date }); }}
            />
          ),
        })}
      />
      <PanelNote className="mt-2">
        {t("Deleting a day also deletes its sessions. During the festival the app opens on today's day.")}
      </PanelNote>
    </>
  );
}

export function RoomsGroupBody({ content, update }: GroupBodyProps) {
  const { t } = useTranslation("editor");
  const list = useScheduleList(content.rooms, "rooms", update);
  return (
    <>
      <ChromeItemList
        items={content.rooms}
        getKey={(r, i) => r.id ?? String(i)}
        onReorder={list.reorder}
        onAdd={() => {
          list.add({ id: crypto.randomUUID(), name: t("Room {{n}}", { n: content.rooms.length + 1 }) });
        }}
        addLabel={t("Add room")}
        emptyLabel={t("No rooms yet")}
        renderItem={(r, index) => ({
          icon: <DoorOpen />,
          label: r.name || t("Room {{n}}", { n: index + 1 }),
          onDelete: () => { list.removeAt(index); },
          name: (
            <InlineTitleInput
              value={r.name}
              onChange={(e) => { list.patchAt(index, { name: e.target.value }); }}
              placeholder={t("Room name")}
              aria-label={t("Room {{n}} name", { n: index + 1 })}
            />
          ),
          control: null,
        })}
      />
      <PanelNote className="mt-2">
        {t("Rooms are the schedule's columns, in this order. Sessions in a deleted room span all rooms.")}
      </PanelNote>
    </>
  );
}

export function CategoriesGroupBody({ content, update }: GroupBodyProps) {
  const { t } = useTranslation("editor");
  const list = useScheduleList(content.categories, "categories", update);
  return (
    <ChromeItemList
      items={content.categories}
      getKey={(c, i) => c.id ?? String(i)}
      onReorder={list.reorder}
      onAdd={() => {
        list.add({ id: crypto.randomUUID(), label: "", color: nextPaletteColor(content.categories.map((c) => c.color)) });
      }}
      addLabel={t("Add category")}
      emptyLabel={t("No categories yet")}
      renderItem={(c, index) => {
        const patch = (p: Record<string, unknown>) => { list.patchAt(index, p); };
        return {
          icon: <Palette />,
          label: c.label || t("Category {{n}}", { n: index + 1 }),
          onDelete: () => { update({ ...removeCategoryPatch(content, c.id ?? "") }); },
          name: (
            <InlineTitleInput
              value={c.label}
              onChange={(e) => { patch({ label: e.target.value }); }}
              placeholder={t("Category name")}
              aria-label={t("Category {{n}} name", { n: index + 1 })}
            />
          ),
          control: (
            <div className="space-y-2">
              <ColorField
                label={t("Card colour")}
                value={c.color}
                defaultValue={SCHEDULE_PALETTE[0] ?? "#4F46E5"}
                onChange={(color) => { patch({ color }); }}
              />
              <ChromeSwitchRow
                label={t("Show in legend")}
                checked={c.hideInLegend !== true}
                onChange={(on) => { patch({ hideInLegend: !on }); }}
              />
            </div>
          ),
        };
      }}
    />
  );
}

export function LevelsGroupBody({ content, update }: GroupBodyProps) {
  const { t } = useTranslation("editor");
  const list = useScheduleList(content.levels, "levels", update);
  return (
    <>
      <ChromeItemList
        items={content.levels}
        getKey={(l, i) => l.id ?? String(i)}
        onReorder={list.reorder}
        onAdd={() => {
          list.add({
            id: crypto.randomUUID(),
            label: "",
            color: nextPaletteColor([...content.categories, ...content.levels].map((x) => x.color)),
          });
        }}
        addLabel={t("Add level")}
        emptyLabel={t("No levels yet")}
        renderItem={(l, index) => {
          const patch = (p: Record<string, unknown>) => { list.patchAt(index, p); };
          return {
            icon: <GraduationCap />,
            label: l.label || t("Level {{n}}", { n: index + 1 }),
            onDelete: () => { update({ ...removeLevelPatch(content, l.id ?? "") }); },
            name: (
              <InlineTitleInput
                value={l.label}
                onChange={(e) => { patch({ label: e.target.value }); }}
                placeholder={t("Level name")}
                aria-label={t("Level {{n}} name", { n: index + 1 })}
              />
            ),
            control: (
              <ColorField
                label={t("Badge colour")}
                value={l.color}
                defaultValue={SCHEDULE_PALETTE[0] ?? "#4F46E5"}
                onChange={(color) => { patch({ color }); }}
              />
            ),
          };
        }}
      />
      <PanelNote className="mt-2">
        {t("Optional: Open level, Intermediate, Advanced… A session's level shows as a badge on its card and in the popup, and visitors can filter the schedule by it. Deleting a level keeps its sessions.")}
      </PanelNote>
    </>
  );
}
