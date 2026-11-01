/**
 * @file ScheduleDayGrid.tsx
 * @description The Schedule section's day grid: the planned blocks of the selected
 * day (from `planScheduleDay`, shared with the poster) as sections of rows of
 * session cards — optional track headers, one time on top of each block, staggered
 * offsets / end gaps / chained-row rise as transparent paddings, per-card start
 * labels — plus the day's empty state. Export-safe.
 */
import {
  ALL_ROOMS,
  sessionArtists,
  sessionPlace,
  type PublicSchedule,
  type PublicScheduleDay,
} from "@/lib/public/schedule";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { tf } from "@/lib/public/ui-strings";
import type { ScheduleDayPlan } from "@/lib/public/schedule-plan";
import { HEADING_FONT, STAGGER_PX_PER_MINUTE, START_LABEL_PX, gridColumns } from "./schedule-style";
import { SessionCard } from "./ScheduleSessionCard";
import { NoMatch } from "./ScheduleNoMatch";
import type { ScheduleLookups } from "./use-schedule-lookups";

interface ScheduleDayGridProps {
  schedule: PublicSchedule;
  day: PublicScheduleDay;
  plan: ScheduleDayPlan;
  /** Level/category filters are active (an empty day then reads "no match"). */
  filtering: boolean;
  bookmarked: ReadonlySet<string>;
  /** Header edit mode: a tap on a card toggles its bookmark instead of opening it. */
  editing: boolean;
  lookups: ScheduleLookups;
  onOpenSession: (id: string) => void;
  onToggleBookmark: (id: string) => void;
}

export function ScheduleDayGrid({ schedule, day, plan, filtering, bookmarked, editing, lookups, onOpenSession, onToggleBookmark }: ScheduleDayGridProps) {
  const lang = usePublicLanguageCode();
  const { enableBookmarks } = schedule;
  const { categoryOf, levelOf, teamOf } = lookups;
  const { sessions: daySessions, columnCount: roomCount, blocks } = plan;
  return (
    <>
      {daySessions.length === 0 && (
        filtering ? (
          <NoMatch />
        ) : (
          <p className="rounded-2xl bg-muted p-6 text-center text-sm text-muted-foreground">
            {tf("scheduleNoSessionsDay", lang, { day: day.label })}
          </p>
        )
      )}

      <div className="space-y-4">
        {blocks.map((block) => {
          const cols = block.columns.length;
          return (
            <section key={block.key} data-schedule-block={block.rows.length}>
              {block.tracks && (
                <div className="mb-2 mt-2 grid gap-2" style={gridColumns(cols)}>
                  {block.columns.map((col, i) => {
                    const track = block.tracks?.[i];
                    return track ? (
                      <h3
                        key={col}
                        style={HEADING_FONT}
                        className="flex items-center justify-center rounded-lg border border-accent/40 bg-accent/10 px-1 py-1.5 text-center text-[10px] font-bold uppercase tracking-wider text-accent"
                      >
                        {track}
                      </h3>
                    ) : <span key={col} aria-hidden />;
                  })}
                </div>
              )}
              {/* One time on top of the block: a lone synchronized row's time, else the block's span. */}
              <p className="mb-1 text-sm font-semibold text-muted-foreground">{block.time}</p>
              {block.rows.map((row) => (
                // Misaligned rows: a later start pushes the card down by its offset, an earlier
                // end pulls its bottom up; their cards print their own time. A chained row rises
                // into the one above by the plan's rise, and every card of it carries the small
                // start label, so the whole row is shifted down by the label's height.
                <div
                  key={row.key}
                  className="grid gap-2"
                  style={{ ...gridColumns(cols), marginTop: row.riseMinutes > 0 ? `${String(-row.riseMinutes * STAGGER_PX_PER_MINUTE)}px` : undefined }}
                  data-schedule-row-cols={cols}
                  data-schedule-row-rise-min={row.riseMinutes > 0 ? row.riseMinutes : undefined}
                >
                  {block.columns.map((col, i) => {
                    const cell = row.cells.find((c) => c.slot === i);
                    if (!cell) return <div key={col} aria-hidden />;
                    const { session, offsetMinutes: offset, endGapMinutes: endGap } = cell;
                    const spansAll = session.roomId === ALL_ROOMS;
                    const paddingTop = row.chained
                      ? START_LABEL_PX + offset * STAGGER_PX_PER_MINUTE
                      : offset > 0 ? Math.max(START_LABEL_PX, offset * STAGGER_PX_PER_MINUTE) : 0;
                    return (
                      <div
                        key={session.id}
                        // The paddings are transparent holes in the timeline; clicks fall through to whatever is under them.
                        className="pointer-events-none relative"
                        data-schedule-offset-min={offset > 0 ? offset : undefined}
                        data-schedule-end-gap-min={endGap > 0 ? endGap : undefined}
                        style={{
                          paddingTop: paddingTop > 0 ? `${String(paddingTop)}px` : undefined,
                          paddingBottom: endGap > 0 ? `${String(endGap * STAGGER_PX_PER_MINUTE)}px` : undefined,
                        }}
                      >
                        {cell.startLabel && (
                          // The card's start time, just above it (the block's time is the first start).
                          <p
                            data-schedule-start-label
                            className="absolute left-1 text-xs font-semibold leading-5 text-muted-foreground"
                            style={{ top: `${String(paddingTop - START_LABEL_PX)}px` }}
                          >
                            {cell.startLabel}
                          </p>
                        )}
                        <SessionCard
                          session={session}
                          photos={sessionArtists(session, schedule)}
                          colour={cell.colour}
                          category={categoryOf(session)}
                          level={levelOf(session)}
                          team={teamOf(session)}
                          teamGlow={schedule.teamGlow}
                          compact={cols >= 3}
                          showTime={(cols < 3 || row.misaligned) && !spansAll}
                          room={roomCount > 1 && !spansAll ? sessionPlace(session, schedule) : undefined}
                          bookmarked={enableBookmarks && bookmarked.has(session.id)}
                          editing={editing}
                          onOpen={() => { if (editing) onToggleBookmark(session.id); else onOpenSession(session.id); }}
                        />
                      </div>
                    );
                  })}
                </div>
              ))}
            </section>
          );
        })}
      </div>
    </>
  );
}
