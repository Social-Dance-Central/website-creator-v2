/**
 * @file ScheduleMyList.tsx
 * @description The Schedule section's "my schedule" view: the visitor's bookmarked
 * sessions of the selected day as a single column of cards, each under its
 * time · place line, with the empty states (filters leave nothing, nothing
 * bookmarked on this day yet / how to start bookmarking from the app header).
 * Export-safe.
 */
import { Bookmark } from "lucide-react";
import {
  sessionArtists,
  sessionPlace,
  sessionTime,
  type PublicSchedule,
  type PublicScheduleDay,
  type PublicScheduleSession,
} from "@/lib/public/schedule";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t, tf } from "@/lib/public/ui-strings";
import { HEADING_FONT, categoryColor } from "./schedule-style";
import { SessionCard } from "./ScheduleSessionCard";
import { NoMatch } from "./ScheduleNoMatch";
import type { ScheduleLookups } from "./use-schedule-lookups";

interface ScheduleMyListProps {
  schedule: PublicSchedule;
  day: PublicScheduleDay;
  /** The selected day's bookmarked sessions (already filtered). */
  sessions: readonly PublicScheduleSession[];
  /** Level/category filters are active (an empty list then reads "no match"). */
  filtering: boolean;
  /** The my-schedule controls live in the app header (changes the empty-state hint). */
  inHeader: boolean;
  /** Bookmarks across all days (non-deleted sessions only). */
  bookmarkCount: number;
  lookups: ScheduleLookups;
  onOpenSession: (id: string) => void;
}

export function ScheduleMyList({ schedule, day, sessions, filtering, inHeader, bookmarkCount, lookups, onOpenSession }: ScheduleMyListProps) {
  const lang = usePublicLanguageCode();
  const { categoryOf, levelOf, teamOf } = lookups;
  return (
    <div className="mx-auto w-full max-w-md space-y-3">
      <h2
        className="text-center text-sm uppercase tracking-widest text-muted-foreground"
        style={HEADING_FONT}
      >
        {tf("scheduleMyDay", lang, { day: day.label })}
      </h2>
      {sessions.length === 0 ? (
        filtering ? (
          <NoMatch />
        ) : inHeader ? (
          <div data-schedule-empty className="py-10 text-center text-muted-foreground">
            <Bookmark className="mx-auto mb-4 h-12 w-12" aria-hidden />
            <p className="font-medium">
              {bookmarkCount > 0 ? tf("scheduleNoBookmarksOnDay", lang, { day: day.label }) : t("scheduleNoBookmarks", lang)}
            </p>
            <p className="mt-2 text-sm">
              {`${t("scheduleTapBefore", lang)} `}<Bookmark className="inline h-4 w-4" aria-hidden />{` ${t("scheduleTapAfter", lang)}`}
            </p>
          </div>
        ) : (
          <p className="rounded-2xl bg-muted p-6 text-center text-sm text-muted-foreground">
            {tf("scheduleNoBookmarksYet", lang, { day: day.label })}
          </p>
        )
      ) : (
        sessions.map((session) => (
          <div key={session.id}>
            <p className="mb-1 text-sm font-semibold text-muted-foreground">
              {[sessionTime(session), sessionPlace(session, schedule)].filter(Boolean).join(" · ")}
            </p>
            <SessionCard
              session={session}
              photos={sessionArtists(session, schedule)}
              colour={categoryColor(categoryOf(session))}
              category={categoryOf(session)}
              level={levelOf(session)}
              team={teamOf(session)}
              teamGlow={schedule.teamGlow}
              compact={false}
              showTime={false}
              bookmarked
              onOpen={() => { onOpenSession(session.id); }}
            />
          </div>
        ))
      )}
    </div>
  );
}
