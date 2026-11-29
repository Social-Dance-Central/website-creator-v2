/**
 * @file poll-options-sync.ts
 * @description Collects the "points pool" (poll) sections of a page into the payloads the
 * editor publishes to the festival backend (organizer-api `savePollOptions`). A pool's
 * per-option point weights are authored in the editor but ENFORCED by the backend, so on
 * Publish the editor pushes each pool's `(option_id, points, label)` set to `pool_options`.
 * Kept separate from the publish hook so the extraction is unit-testable.
 */

/** One pool's trusted settings: the question (`OrganizerApi.savePollQuestion`: kind,
 *  free-text points, explanation) and its option weights (`savePollOptions`). */
export interface PollOptionSync {
  pollId: string;
  /** "choice" (quiz), "text" (free-text answer, sent anonymously) or "vote" (favourite,
   *  changeable, never your own team's option). */
  kind: "choice" | "text" | "vote";
  /** Points a free-text answer (default 1) or a vote (default 0) earns; unused for "choice". */
  textPoints: number;
  /** Shown to the attendee after answering; undefined when empty. */
  explanation?: string;
  options: { optionId: string; points: number; teamPoints: Record<string, number>; label?: string; team?: string }[];
}

interface SectionLike {
  type?: unknown;
  content?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function clampPoints(raw: unknown): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) ? Math.min(1000, Math.max(0, Math.round(n))) : 0;
}

/**
 * Every poll section with a stable `poll_id` becomes one sync payload. Options without a
 * non-empty string id are dropped (they have no stored answer key yet); points default to
 * 0 and are clamped to 0–1000. A poll with no usable options still syncs (an empty set),
 * which clears any stale weights for that poll in the backend.
 */
export function collectPollOptionSyncs(sections: readonly SectionLike[] | undefined): PollOptionSync[] {
  return (sections ?? []).flatMap((section) => {
    if (section.type !== "poll" || !isRecord(section.content)) return [];
    const content = section.content;
    const pollId = typeof content.poll_id === "string" ? content.poll_id.trim() : "";
    if (!pollId) return [];
    const rawOptions = Array.isArray(content.options) ? content.options : [];
    const options = rawOptions.flatMap((option) => {
      if (!isRecord(option)) return [];
      const optionId = typeof option.id === "string" ? option.id.trim() : "";
      if (!optionId) return [];
      const label = typeof option.label === "string" && option.label.trim().length > 0 ? option.label : undefined;
      const teamPoints: Record<string, number> = {};
      if (Array.isArray(option.team_bonuses)) {
        for (const bonus of option.team_bonuses) {
          if (!isRecord(bonus)) continue;
          const team = typeof bonus.team === "string" ? bonus.team.trim() : "";
          if (!team) continue;
          teamPoints[team] = clampPoints(bonus.points);
        }
      }
      const team = typeof option.team === "string" && option.team.trim().length > 0 ? option.team.trim() : undefined;
      return [{ optionId, points: clampPoints(option.points), teamPoints, label, ...(team ? { team } : {}) }];
    });
    const kind = content.answer_type === "text" || content.answer_type === "vote" ? content.answer_type : "choice";
    const explanation = typeof content.explanation === "string" && content.explanation.trim().length > 0
      ? content.explanation.trim()
      : undefined;
    return [{
      pollId,
      kind,
      textPoints: content.text_points === undefined ? (kind === "vote" ? 0 : 1) : clampPoints(content.text_points),
      explanation,
      // A free-text question has no options; an empty set clears any stale weights.
      options: kind === "text" ? [] : options,
    }];
  });
}
