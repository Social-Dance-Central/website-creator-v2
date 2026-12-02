/**
 * @file SurveyResults.tsx
 * @description The "Surveys" block of the admin Stats tab (/manage): for each published
 * survey (festival schemas 39–40) the response count, the team points its counted submissions earned
 * (the survey's own tally, e.g. towards next year), a per-question summary — choice counts,
 * 1–5 averages with N/A left out, NPS (% promoters 9–10 minus % detractors 0–6) — and a CSV
 * download with one column per question and per matrix row. The answers are anonymous: the
 * backend stores no author with them and returns them in random order. From schema 42 the
 * backend sends only the latest 1000 answers of a bigger survey: the count shows the total, and
 * the stats and the CSV (named `…-latest-1000-…`) say they cover the latest 1000. Export-safe.
 */
import { useContext, useMemo, type ReactNode } from "react";
import type { SurveyReport } from "@/lib/public/organizer-api";
import { findTeam } from "@/components/public/account/account-ui";
import { readSurveyDefinition, type SurveyAnswers } from "@/lib/public/survey";
import { summarizeSurvey, surveyCsv, type QuestionSummary } from "@/lib/public/survey-report";
import { ghostButton, useManageText, type ManageText } from "./manage-ui";
import { ManageTeamsContext } from "./PersonPass";

function average(value: number | null): string {
  return value === null ? "–" : value.toFixed(1);
}

function SummaryRow({ summary, text }: { summary: QuestionSummary; text: ManageText }) {
  const q = summary.question;
  let detail: ReactNode = null;
  if (summary.choices) {
    detail = (
      <ul className="mt-1 flex flex-col gap-0.5">
        {[...summary.choices].sort((a, b) => b.count - a.count).map((c) => (
          <li key={c.id} className="flex justify-between gap-3 text-base">
            <span className="min-w-0 truncate">{c.label}</span>
            <span className="shrink-0 font-semibold tabular-nums">{c.count}</span>
          </li>
        ))}
      </ul>
    );
  } else if (summary.items) {
    detail = (
      <ul className="mt-1 flex flex-col gap-0.5">
        {summary.items.map((item) => (
          <li key={item.id} className="flex justify-between gap-3 text-base">
            <span className="min-w-0 truncate">{item.label}</span>
            <span className="shrink-0 tabular-nums">
              <span className="font-semibold">{average(item.stats.average)}</span>
              <span className="ml-1 text-sm text-muted-foreground">{`(${String(item.stats.count)}${item.stats.na ? ` · ${text("statsSurveyNa", { count: item.stats.na })}` : ""})`}</span>
            </span>
          </li>
        ))}
      </ul>
    );
  }
  let headline: string;
  if (q.type === "nps") headline = text("statsSurveyNps", { value: summary.nps === null || summary.nps === undefined ? "–" : String(summary.nps), count: summary.answered });
  else if (summary.rating) {
    headline = text("statsSurveyAverage", { value: average(summary.rating.average), count: summary.rating.count })
      + (summary.rating.na ? ` · ${text("statsSurveyNa", { count: summary.rating.na })}` : "");
  } else if (q.type === "text") headline = text("statsSurveyTexts", { count: summary.answered });
  else headline = "";
  return (
    <li className="py-2">
      <p className="text-base font-medium text-card-foreground">{q.label || q.id}</p>
      {headline && <p className="text-sm text-muted-foreground">{headline}</p>}
      {detail}
    </li>
  );
}

function SurveyCard({ report }: { report: SurveyReport }) {
  const text = useManageText();
  const teams = useContext(ManageTeamsContext);
  const definition = useMemo(() => readSurveyDefinition(report.definition), [report.definition]);
  const responses = report.responses as SurveyAnswers[];
  const summaries = useMemo(() => summarizeSurvey(definition, responses), [definition, responses]);
  const title = report.title ?? report.surveyId;
  const total = Math.max(report.responsesTotal, report.responses.length);

  const download = () => {
    const url = URL.createObjectURL(new Blob([surveyCsv(definition, responses)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    const latest = report.truncated ? `-latest-${String(report.responses.length)}` : "";
    link.download = `survey-${report.surveyId}${latest}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => { URL.revokeObjectURL(url); }, 1000);
  };

  return (
    <section className="rounded-2xl border border-border bg-card p-4 text-card-foreground" data-testid={`survey-report-${report.surveyId}`}>
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-base font-semibold">{title}</h3>
          <p className="text-sm text-muted-foreground">
            {text("statsSurveyResponses", { count: total })}
            {!report.open && ` · ${text("statsSurveyClosed")}`}
          </p>
          {report.truncated && (
            <p className="text-sm text-muted-foreground" data-testid={`survey-truncated-${report.surveyId}`}>
              {text("statsSurveyTruncated", { shown: report.responses.length, count: total })}
            </p>
          )}
        </div>
        <button type="button" className={`${ghostButton} shrink-0 whitespace-nowrap`} onClick={download} disabled={report.responses.length === 0}>
          {text("statsSurveyDownload")}
        </button>
      </div>
      <h4 className="mt-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{text("statsSurveyTeamPoints")}</h4>
      <p className="text-sm text-muted-foreground">{text("statsSurveyCounted", { count: report.counted })}</p>
      <ul className="divide-y divide-border">
        {report.teams.map((t) => (
          <li key={t.team ?? "-"} className="flex items-baseline justify-between gap-3 py-2">
            <span className="flex min-w-0 items-center gap-2 text-base">
              {t.team && <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: findTeam(teams, t.team)?.color }} aria-hidden="true" />}
              <span className="truncate">{t.team ?? text("statsSurveyNoTeam")}</span>
            </span>
            <span className="shrink-0 text-base font-semibold tabular-nums">
              {t.points}
              <span className="ml-1 text-sm font-normal text-muted-foreground">{`(${String(t.submissions)})`}</span>
            </span>
          </li>
        ))}
      </ul>
      {report.responses.length > 0 && (
        <>
          <h4 className="mt-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{text("statsSurveyAnswers")}</h4>
          <ul className="divide-y divide-border">
            {summaries.map((s) => <SummaryRow key={s.question.id} summary={s} text={text} />)}
          </ul>
        </>
      )}
    </section>
  );
}

export function SurveyResults({ reports }: { reports: readonly SurveyReport[] }) {
  const text = useManageText();
  if (reports.length === 0) return null;
  return (
    <div className="flex flex-col gap-4" data-testid="survey-results">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{text("statsSurveys")}</h2>
      <p className="text-sm text-muted-foreground">{text("statsSurveyNote")}</p>
      {reports.map((r) => <SurveyCard key={r.surveyId} report={r} />)}
    </div>
  );
}
