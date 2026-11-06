/**
 * @file ScheduleHeaderButtons.tsx
 * @description The My schedule controls the Schedule section portals into the app
 * header's actions slot, as in the original festival app: an eye button that
 * filters the schedule to my bookmarked sessions (with a count badge) and a
 * bookmark button that turns on edit mode (tapping a session card toggles its
 * bookmark). Two 40px round icon buttons, aria-pressed; the section owns the
 * (mutually exclusive) mode state and passes it in. Each keeps ONE label whatever
 * its state, so a screen reader hears the state once (from aria-pressed), not a
 * swapped label on top of it. Export-safe.
 */
import { Bookmark, Eye } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t, tf } from "@/lib/public/ui-strings";
import type { ScheduleMode } from "./use-schedule-mode";

const BUTTON = "relative flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-current/10";
const ON = { backgroundColor: "var(--primary)", color: "var(--primary-foreground)" } as const;

interface ScheduleHeaderButtonsProps {
  mode: ScheduleMode;
  /** Bookmarked sessions across all days (badge on the eye). */
  count: number;
  onToggleMine: () => void;
  onToggleEdit: () => void;
}

export function ScheduleHeaderButtons({ mode, count, onToggleMine, onToggleEdit }: ScheduleHeaderButtonsProps) {
  const lang = usePublicLanguageCode();
  const mine = mode === "mine";
  const edit = mode === "edit";
  return (
    <>
      <button
        type="button"
        onClick={onToggleMine}
        aria-pressed={mine}
        aria-label={`${t("scheduleShowMine", lang)}${count > 0 ? ` ${tf("scheduleBookmarkedCount", lang, { count })}` : ""}`}
        data-schedule-header-filter
        className={BUTTON}
        style={mine ? ON : undefined}
      >
        <Eye className="h-5 w-5" aria-hidden />
        {count > 0 && (
          <span
            data-schedule-header-count
            aria-hidden
            className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[11px] font-bold leading-none tabular-nums text-accent-foreground"
          >
            {count}
          </span>
        )}
      </button>
      <button
        type="button"
        onClick={onToggleEdit}
        aria-pressed={edit}
        aria-label={t("scheduleEditBookmarks", lang)}
        data-schedule-header-edit
        className={BUTTON}
        style={edit ? ON : undefined}
      >
        <Bookmark className={cn("h-5 w-5", edit && "fill-current")} aria-hidden />
      </button>
    </>
  );
}
