/**
 * @file ScheduleDisplayGroup.tsx
 * @description Body of the Schedule tab's Display group: the all-rooms label and the
 * switches for the category legend, the level/category filters, the team glow
 * (only with Teams & scores on) and the My schedule bookmarks (only with the My
 * schedule plugin on). Editor-only.
 */
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import type { PublicSchedule } from "@/lib/public/schedule";
import type { ScheduleUpdate } from "./use-schedule-list";

interface DisplayGroupBodyProps {
  schedule: PublicSchedule;
  /** The schedule section's raw content bag (the stored all-rooms label). */
  raw: Record<string, unknown>;
  teamsOn: boolean;
  /** The My schedule plugin is on (Admin → App mode). */
  mySchedule: boolean;
  update: ScheduleUpdate;
}

export function DisplayGroupBody({ schedule, raw, teamsOn, mySchedule, update }: DisplayGroupBodyProps) {
  const { t } = useTranslation("editor");
  return (
    <div className="space-y-3">
      <FieldRow label={t("All-rooms label")} help={t("Shown as the place of sessions that span every room.")}>
        <Input
          value={typeof raw.all_rooms_label === "string" ? raw.all_rooms_label : ""}
          onChange={(e) => { update({ all_rooms_label: e.target.value }); }}
          placeholder={t("Main Room")}
        />
      </FieldRow>
      <ChromeSwitchRow
        label={t("Category legend")}
        help={t("Pinned to the bottom of the schedule.")}
        checked={schedule.showLegend}
        onChange={(on) => { update({ show_legend: on }); }}
      />
      <ChromeSwitchRow
        label={t("Level and category filters")}
        help={t("Dropdowns under the day tabs that narrow the schedule. Each one appears only when there is something to pick.")}
        checked={schedule.showFilters}
        onChange={(on) => { update({ show_filters: on }); }}
      />
      {teamsOn && (
        <ChromeSwitchRow
          label={t("Team glow effects")}
          help={t("Halos in team colours and a pulsing team emblem.")}
          checked={schedule.teamGlow}
          onChange={(on) => { update({ team_glow: on }); }}
        />
      )}
      {mySchedule && (
        <ChromeSwitchRow
          label={t("My schedule bookmarks")}
          help={t("Visitors bookmark sessions (saved on their device only) and can share them as an Instagram story.")}
          checked={schedule.enableBookmarks}
          onChange={(on) => { update({ enable_bookmarks: on }); }}
        />
      )}
    </div>
  );
}
