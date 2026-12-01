/**
 * @file survey-sync.ts
 * @description Collects the survey sections of a page into the payloads the editor publishes
 * to the festival backend (organizer-api `saveSurvey`, schema 39). The backend enforces a
 * survey's points and open/closed state when an attendee submits, and labels the admin report
 * with the published definition, so on Publish the editor pushes each survey there. Kept
 * separate from the publish hook so the extraction is unit-testable.
 */

export interface SurveySync {
  surveyId: string;
  title?: string;
  /** Team points one submission earns (default 1, clamped 0–1000). */
  points: number;
  open: boolean;
  /** `{ steps }` exactly as authored (the shape `readSurveyDefinition` reads). */
  definition: Record<string, unknown>;
}

interface SectionLike {
  type?: unknown;
  content?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function clampPoints(raw: unknown): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) ? Math.min(1000, Math.max(0, Math.round(n))) : 1;
}

/** Every survey section with a stable `survey_id` becomes one sync payload. */
export function collectSurveySyncs(sections: readonly SectionLike[] | undefined): SurveySync[] {
  return (sections ?? []).flatMap((section) => {
    if (section.type !== "survey" || !isRecord(section.content)) return [];
    const content = section.content;
    const surveyId = typeof content.survey_id === "string" ? content.survey_id.trim() : "";
    if (!surveyId) return [];
    const title = typeof content.title === "string" && content.title.trim() ? content.title.trim() : undefined;
    return [{
      surveyId,
      ...(title ? { title } : {}),
      points: content.points === undefined ? 1 : clampPoints(content.points),
      open: content.open !== false,
      definition: { steps: Array.isArray(content.steps) ? content.steps : [] },
    }];
  });
}
