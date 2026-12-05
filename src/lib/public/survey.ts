/**
 * @file survey.ts
 * @description The survey model shared by the app's `survey` section, the editor's publish
 * sync and the admin report in /manage → Stats. A survey is a list of STEPS (shown one at a
 * time), each holding QUESTIONS of six kinds: single choice, multiple choice (optional
 * maximum), a 1–5 rating, a rating matrix (one 1–5 score per item), a 0–10 NPS score and
 * free text. Ratings and matrices may offer N/A, which counts as answered but is left out of
 * every average. A question can be CONDITIONAL (`show_if`): it shows only when an earlier
 * choice question has one of the listed answers; a hidden question is never required and is
 * never submitted.
 *
 * Answers are a flat JSON object keyed by question id: a choice id (single), a list of
 * choice ids (multiple), a number or "na" (rating / NPS), `{ itemId: number | "na" }`
 * (matrix) or a string (text). An "Other" choice's text goes under `<question id>__other`.
 *
 * The admin report (CSV, averages, NPS) lives in ./survey-report.ts.
 *
 * Pure and dependency-free → export-safe (`src/lib/public`).
 */

export type SurveyQuestionType = "single" | "multiple" | "rating" | "matrix" | "nps" | "text";

/** Named label pairs for the two ends of a scale. */
export type SurveyScale = "satisfaction" | "agreement" | "quality" | "ease" | "extent" | "likelihood";

export interface SurveyChoice {
  id: string;
  label: string;
  /** Picking it opens a text field ("Other"). */
  other?: boolean;
}

export interface SurveyMatrixItem {
  id: string;
  label: string;
}

export interface SurveyCondition {
  /** The id of an earlier single- or multiple-choice question. */
  question: string;
  /** The question shows when that question's answer is (or includes) one of these choice ids. */
  anyOf: string[];
}

export interface SurveyQuestion {
  id: string;
  type: SurveyQuestionType;
  label: string;
  help?: string;
  required: boolean;
  /** Single / multiple choice. */
  options: SurveyChoice[];
  /** Multiple choice: the most choices allowed (undefined = no limit). */
  max?: number;
  /** Rating matrix rows. */
  items: SurveyMatrixItem[];
  /** Rating / matrix: which end labels to use. */
  scale?: SurveyScale;
  lowLabel?: string;
  highLabel?: string;
  /** Rating / matrix: offer "N/A". */
  allowNa: boolean;
  showIf?: SurveyCondition;
  placeholder?: string;
}

export interface SurveyStep {
  id: string;
  title: string;
  intro?: string;
  questions: SurveyQuestion[];
}

export interface SurveyDefinition {
  steps: SurveyStep[];
}

export type SurveyRating = number | "na";
/** A choice id or text, choice ids, a score, or (rating "na" is a string) a matrix row. */
export type SurveyAnswer = string | string[] | number | Record<string, SurveyRating>;
export type SurveyAnswers = Record<string, SurveyAnswer>;

export const SURVEY_NA = "na" as const;
/** Suffix of the key holding an "Other" choice's text. */
export const OTHER_SUFFIX = "__other";
/**
 * The longest survey text answer (and "Other" text) the app sends; `submit_survey` (festival
 * schema 42) cuts at the same number. The app counts UTF-16 code units (`slice`, `maxLength`)
 * and SQL `left()` counts characters, which are never more, so the server never cuts anything
 * the app sends. Not the quiz's free-text limit (PollSection, 1000).
 */
export const SURVEY_TEXT_ANSWER_MAX = 2000;

const QUESTION_TYPES: readonly SurveyQuestionType[] = ["single", "multiple", "rating", "matrix", "nps", "text"];
const SCALES: readonly SurveyScale[] = ["satisfaction", "agreement", "quality", "ease", "extent", "likelihood"];

/** End labels per scale (low → high). */
export const SCALE_LABELS: Record<SurveyScale, readonly [string, string]> = {
  satisfaction: ["Very dissatisfied", "Very satisfied"],
  agreement: ["Strongly disagree", "Strongly agree"],
  quality: ["Very poor", "Excellent"],
  ease: ["Very difficult", "Very easy"],
  extent: ["Not at all", "To a great extent"],
  likelihood: ["Very unlikely", "Very likely"],
};
export const NPS_LABELS = ["Not at all likely", "Extremely likely"] as const;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

function readChoices(raw: unknown): SurveyChoice[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    if (!isRecord(entry)) return [];
    const id = text(entry.id)?.trim();
    if (!id) return [];
    return [{ id, label: text(entry.label) ?? id, ...(entry.other === true ? { other: true } : {}) }];
  });
}

function readItems(raw: unknown): SurveyMatrixItem[] {
  return readChoices(raw).map(({ id, label }) => ({ id, label }));
}

function readQuestion(raw: unknown): SurveyQuestion | null {
  if (!isRecord(raw)) return null;
  const id = text(raw.id)?.trim();
  if (!id) return null;
  const type = QUESTION_TYPES.includes(raw.type as SurveyQuestionType) ? (raw.type as SurveyQuestionType) : "text";
  const maxRaw = typeof raw.max === "number" ? raw.max : Number(raw.max);
  const showIfRaw = isRecord(raw.show_if) ? raw.show_if : null;
  const condQuestion = showIfRaw ? text(showIfRaw.question)?.trim() : undefined;
  const anyOf = showIfRaw && Array.isArray(showIfRaw.any_of)
    ? showIfRaw.any_of.filter((v): v is string => typeof v === "string" && v.length > 0)
    : [];
  return {
    id,
    type,
    label: text(raw.label) ?? "",
    help: text(raw.help),
    required: raw.required === true,
    options: readChoices(raw.options),
    max: Number.isFinite(maxRaw) && maxRaw >= 1 ? Math.round(maxRaw) : undefined,
    items: readItems(raw.items),
    scale: SCALES.includes(raw.scale as SurveyScale) ? (raw.scale as SurveyScale) : undefined,
    lowLabel: text(raw.low_label),
    highLabel: text(raw.high_label),
    allowNa: raw.allow_na === true,
    showIf: condQuestion && anyOf.length > 0 ? { question: condQuestion, anyOf } : undefined,
    placeholder: text(raw.placeholder),
  };
}

/**
 * The survey definition from a section's content (or the copy the editor published to the
 * festival backend — same shape). Tolerant: entries without an id are dropped.
 */
export function readSurveyDefinition(content: unknown): SurveyDefinition {
  const raw = isRecord(content) && Array.isArray(content.steps) ? content.steps : [];
  const steps = raw.flatMap((step) => {
    if (!isRecord(step)) return [];
    const id = text(step.id)?.trim();
    if (!id) return [];
    const questions = Array.isArray(step.questions)
      ? step.questions.flatMap((q) => { const parsed = readQuestion(q); return parsed ? [parsed] : []; })
      : [];
    return [{ id, title: text(step.title) ?? "", intro: text(step.intro), questions }];
  });
  return { steps };
}

/** The end labels of a rating or matrix question. */
export function scaleLabels(question: Pick<SurveyQuestion, "type" | "scale" | "lowLabel" | "highLabel">): [string, string] {
  const base = question.type === "nps" ? NPS_LABELS : SCALE_LABELS[question.scale ?? "satisfaction"];
  return [question.lowLabel ?? base[0], question.highLabel ?? base[1]];
}

/** The choice ids picked in an answer (a single id or a list). */
export function choiceIdsOf(answer: unknown): string[] {
  if (typeof answer === "string") return [answer];
  if (Array.isArray(answer)) return answer.filter((id): id is string => typeof id === "string");
  return [];
}

/** Every question of the survey, in order. */
export function allQuestions(definition: SurveyDefinition): SurveyQuestion[] {
  return definition.steps.flatMap((s) => s.questions);
}

/**
 * Whether a question shows, given the answers so far. A condition on a question that is
 * itself hidden (or missing) hides this one too.
 */
export function isQuestionVisible(definition: SurveyDefinition, question: SurveyQuestion, answers: SurveyAnswers): boolean {
  const byId = new Map(allQuestions(definition).map((q) => [q.id, q]));
  const seen = new Set<string>();
  let current: SurveyQuestion = question;
  while (current.showIf) {
    if (seen.has(current.id)) return false;
    seen.add(current.id);
    const cond: SurveyCondition = current.showIf;
    const picked = choiceIdsOf(answers[cond.question]);
    if (!picked.some((id) => cond.anyOf.includes(id))) return false;
    const parent = byId.get(cond.question);
    if (!parent) return false;
    current = parent;
  }
  return true;
}

function isRating(value: unknown, allowNa: boolean, min: number, max: number): value is SurveyRating {
  if (value === SURVEY_NA) return allowNa;
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

/** Whether a question has a complete answer (N/A counts as answered). */
export function isAnswered(question: SurveyQuestion, answers: SurveyAnswers): boolean {
  const value = answers[question.id];
  switch (question.type) {
    case "single":
      return typeof value === "string" && question.options.some((o) => o.id === value);
    case "multiple":
      return Array.isArray(value) && value.some((id) => question.options.some((o) => o.id === id));
    case "rating":
      return isRating(value, question.allowNa, 1, 5);
    case "nps":
      return isRating(value, false, 0, 10);
    case "matrix":
      return isRecord(value) && question.items.length > 0
        && question.items.every((item) => isRating(value[item.id], question.allowNa, 1, 5));
    case "text":
      return typeof value === "string" && value.trim().length > 0;
  }
}

/** The ids of the visible required questions of a step that are not answered yet. */
export function missingAnswers(definition: SurveyDefinition, step: SurveyStep, answers: SurveyAnswers): string[] {
  return step.questions
    .filter((q) => q.required && isQuestionVisible(definition, q, answers) && !isAnswered(q, answers))
    .map((q) => q.id);
}

/**
 * The answers to send: only visible questions, only valid values (a matrix keeps its
 * answered items, a multiple choice keeps known ids within its maximum, texts are trimmed),
 * an "Other" text only when that choice is picked and its key is not another question's id, and
 * of two questions with one id only the first (as submit_survey).
 */
export function submittableAnswers(definition: SurveyDefinition, answers: SurveyAnswers): SurveyAnswers {
  const out: SurveyAnswers = {};
  // A real question id always wins over an "Other" text key (as submit_survey, schema 42).
  const questionIds = new Set(allQuestions(definition).map((q) => q.id));
  // A repeated question id: only the first question with it counts, as on the server (marked
  // before any check, so a later twin never sends what the first would not).
  const seen = new Set<string>();
  for (const q of allQuestions(definition)) {
    if (seen.has(q.id)) continue;
    seen.add(q.id);
    if (!isQuestionVisible(definition, q, answers)) continue;
    const value = answers[q.id];
    switch (q.type) {
      case "single":
        if (typeof value === "string" && q.options.some((o) => o.id === value)) out[q.id] = value;
        break;
      case "multiple":
        if (Array.isArray(value)) {
          const known = value.filter((id, i) => value.indexOf(id) === i && q.options.some((o) => o.id === id));
          const kept = q.max ? known.slice(0, q.max) : known;
          if (kept.length > 0) out[q.id] = kept;
        }
        break;
      case "rating":
        if (isRating(value, q.allowNa, 1, 5)) out[q.id] = value;
        break;
      case "nps":
        if (isRating(value, false, 0, 10)) out[q.id] = value;
        break;
      case "matrix":
        if (isRecord(value)) {
          const row: Record<string, SurveyRating> = {};
          for (const item of q.items) {
            const v = value[item.id];
            if (isRating(v, q.allowNa, 1, 5)) row[item.id] = v;
          }
          if (Object.keys(row).length > 0) out[q.id] = row;
        }
        break;
      case "text":
        if (typeof value === "string" && value.trim()) out[q.id] = value.trim().slice(0, SURVEY_TEXT_ANSWER_MAX);
        break;
    }
    const otherIds = q.options.filter((o) => o.other).map((o) => o.id);
    const picked = choiceIdsOf(out[q.id]);
    const otherText = answers[q.id + OTHER_SUFFIX];
    if (otherIds.some((id) => picked.includes(id)) && !questionIds.has(q.id + OTHER_SUFFIX)
        && typeof otherText === "string" && otherText.trim()) {
      out[q.id + OTHER_SUFFIX] = otherText.trim().slice(0, SURVEY_TEXT_ANSWER_MAX);
    }
  }
  return out;
}
