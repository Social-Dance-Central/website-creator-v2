/**
 * @file survey-report.ts
 * @description The admin side of the survey model (src/lib/public/survey.ts), kept apart so
 * the app's survey section chunk does not carry it: the CSV export of the anonymous responses
 * (one column per question, per matrix row and per "Other" text; choices as labels, N/A as
 * "N/A") and the per-question summary for /manage → Stats (choice counts, 1–5 and 0–10
 * distributions, averages with N/A left out, NPS = % promoters 9–10 − % detractors 0–6).
 * Pure and dependency-free → export-safe (`src/lib/public`).
 */
import {
  OTHER_SUFFIX,
  SURVEY_NA,
  allQuestions,
  choiceIdsOf,
  isRecord,
  type SurveyAnswers,
  type SurveyChoice,
  type SurveyDefinition,
  type SurveyQuestion,
  type SurveyRating,
} from "./survey";

function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function ratingCell(value: unknown): string {
  if (value === SURVEY_NA) return "N/A";
  return typeof value === "number" && Number.isFinite(value) ? String(value) : "";
}

function labelOf(options: readonly SurveyChoice[], id: string): string {
  return options.find((o) => o.id === id)?.label ?? id;
}

/**
 * The responses as CSV (with a BOM so Excel reads accents): one row per response, one column
 * per question — and one per matrix item, plus an "(other)" column after a choice question
 * with an Other option. Choices are written as their labels; N/A as "N/A".
 */
export function surveyCsv(definition: SurveyDefinition, responses: readonly SurveyAnswers[]): string {
  const columns: { header: string; cell: (a: SurveyAnswers) => string }[] = [];
  for (const step of definition.steps) {
    for (const q of step.questions) {
      const header = q.label || q.id;
      switch (q.type) {
        case "single":
          columns.push({ header, cell: (a) => (typeof a[q.id] === "string" ? labelOf(q.options, a[q.id] as string) : "") });
          break;
        case "multiple":
          columns.push({ header, cell: (a) => choiceIdsOf(a[q.id]).map((id) => labelOf(q.options, id)).join("; ") });
          break;
        case "rating":
        case "nps":
          columns.push({ header, cell: (a) => ratingCell(a[q.id]) });
          break;
        case "matrix":
          for (const item of q.items) {
            columns.push({
              header: `${header} — ${item.label}`,
              cell: (a) => { const row = a[q.id]; return isRecord(row) ? ratingCell(row[item.id]) : ""; },
            });
          }
          break;
        case "text":
          columns.push({ header, cell: (a) => (typeof a[q.id] === "string" ? (a[q.id] as string) : "") });
          break;
      }
      if (q.options.some((o) => o.other)) {
        columns.push({ header: `${header} (other)`, cell: (a) => (typeof a[q.id + OTHER_SUFFIX] === "string" ? (a[q.id + OTHER_SUFFIX] as string) : "") });
      }
    }
  }
  const lines = [columns.map((c) => csvCell(c.header)).join(",")];
  for (const response of responses) lines.push(columns.map((c) => csvCell(c.cell(response))).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n";
}

export interface RatingStats {
  /** Numeric answers (N/A excluded). */
  count: number;
  na: number;
  /** Average of the numeric answers; null when there are none. */
  average: number | null;
  /** How many answered each value (index = score; 1–5 for ratings, 0–10 for NPS). */
  distribution: number[];
}

export interface QuestionSummary {
  question: SurveyQuestion;
  /** Responses with an answer to this question. */
  answered: number;
  /** Single / multiple: answers per choice id. */
  choices?: { id: string; label: string; count: number }[];
  rating?: RatingStats;
  /** Matrix: per item. */
  items?: { id: string; label: string; stats: RatingStats }[];
  /** NPS: % promoters (9–10) minus % detractors (0–6), rounded; null with no answers. */
  nps?: number | null;
}

function ratingStats(values: readonly unknown[], max: number): RatingStats {
  const distribution = Array.from({ length: max + 1 }, () => 0);
  let count = 0;
  let na = 0;
  let sum = 0;
  for (const v of values) {
    if (v === SURVEY_NA) { na += 1; continue; }
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > max) continue;
    count += 1;
    sum += v;
    distribution[v] = (distribution[v] ?? 0) + 1;
  }
  return { count, na, average: count > 0 ? sum / count : null, distribution };
}

/** NPS = % promoters (9–10) − % detractors (0–6), rounded to a whole number. */
export function npsScore(scores: readonly number[]): number | null {
  if (scores.length === 0) return null;
  const promoters = scores.filter((s) => s >= 9).length;
  const detractors = scores.filter((s) => s <= 6).length;
  return Math.round(((promoters - detractors) / scores.length) * 100);
}

/** Counts, distributions and N/A-free averages per question, for the admin report. */
export function summarizeSurvey(definition: SurveyDefinition, responses: readonly SurveyAnswers[]): QuestionSummary[] {
  return allQuestions(definition).map((q): QuestionSummary => {
    const values = responses.map((r): unknown => r[q.id]).filter((v) => v !== undefined && v !== null && v !== "");
    switch (q.type) {
      case "single":
      case "multiple": {
        const counts = new Map<string, number>();
        for (const v of values) for (const id of choiceIdsOf(v)) counts.set(id, (counts.get(id) ?? 0) + 1);
        return {
          question: q,
          answered: values.length,
          choices: q.options.map((o) => ({ id: o.id, label: o.label, count: counts.get(o.id) ?? 0 })),
        };
      }
      case "rating": {
        const stats = ratingStats(values, 5);
        return { question: q, answered: stats.count + stats.na, rating: stats };
      }
      case "nps": {
        const stats = ratingStats(values, 10);
        const scores = values.filter((v): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 10);
        return { question: q, answered: stats.count, rating: stats, nps: npsScore(scores) };
      }
      case "matrix": {
        const rows = values.filter((v): v is Record<string, SurveyRating> => isRecord(v));
        return {
          question: q,
          answered: rows.length,
          items: q.items.map((item) => ({ id: item.id, label: item.label, stats: ratingStats(rows.map((r) => r[item.id]), 5) })),
        };
      }
      case "text":
        return { question: q, answered: values.filter((v) => typeof v === "string" && v.trim()).length };
    }
  });
}
