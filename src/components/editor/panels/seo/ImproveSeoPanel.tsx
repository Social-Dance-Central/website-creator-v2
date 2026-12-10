/**
 * @file ImproveSeoPanel.tsx
 * @description Body of Analytics → "Search & AI visibility". Owner decision 2026-12-09: improving a
 * website's SEO is one sentence to Claude, one look at the changes, one Publish. So the panel shows,
 * from top to bottom and only when there is something to show:
 * 1. "Improve with Claude": opens the Claude app with the sentence typed in. Claude's
 *    `improve_website` tool (server/web/mcp/improve.ts) does the whole job without questions, and
 *    the panel follows it by itself (`useVisibilityRun`);
 * 2. "Review the changes" (first on screen while there are any): every change Claude made in the draft since the last publish, each with
 *    Undo, and one Publish button. Changes an answer only suggests are written with one "Apply all";
 * 3. "How people find you": the result in plain words, and what only the owner can add;
 * 4. "Details" (`VisibilityDetails`, closed): the visibility score, who ranks above the website and
 *    the checks on its pages. Nothing in it needs setting up or sending.
 */
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Loader2, Rocket } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { fieldLabelClass } from "@/components/editor/shared/FieldRow";
import { PanelDivision } from "@/components/editor/shared/PanelDivision";
import { PanelEyebrow } from "@/components/editor/shared/PanelGroup";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { PanelCallout } from "@/components/editor/shared/PanelCallout";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";
import { useDraftEdits } from "@/hooks/editor/use-draft-edits";
import { useVisibilityRun } from "@/hooks/editor/use-visibility-run";
import { collectSiteFacts } from "@/lib/editor/seo/site-facts";
import { connectorUrl } from "@/lib/editor/seo/visibility-connector";
import { draftEditState, fieldsByTarget, splitByPublish } from "@/lib/editor/seo/draft-edits";
import { createUndoGesture } from "@/lib/editor/undo-gesture";
import { loadAppliedAt, storeAppliedAt } from "@/lib/editor/seo/visibility-storage";
import { isApplied, resolveChange, type ResolvedChange } from "@/lib/editor/seo/visibility-apply";
import {
  evaluateReport,
  foundByNewCustomers,
  siteKeyOf,
  type AiCitation,
  type FoundCount,
  type VisibilityOutcome,
  type VisibilityReport,
} from "@/lib/editor/seo/visibility-report";
import { ChangeLine, ClaudeEditList, draftTargetLabel, type RestoreDraftFields, type UpdateSection } from "./ClaudeChanges";
import { AskClaude } from "./AskClaude";
import { VisibilityDetails } from "./VisibilityDetails";
import type { Page } from "@/types";
import type { UpdatePage } from "@/store";

type T = TFunction<"editor">;

export interface ImproveSeoPanelProps {
  page: Page;
  updatePage: UpdatePage;
  updateSection: UpdateSection;
  /** Writes old values back when a change is undone (editor store `restoreDraftFields`). */
  restoreDraftFields: RestoreDraftFields;
  /** The toolbar's Publish. */
  onPublish: () => void;
  isPublishing: boolean;
  /** Told the date of the page's answer whenever it changes (null: none), for the group's summary. */
  onChecked?: (date: string | null) => void;
}

/** A change an answer suggests and the editor can write. */
type Suggestion = Extract<ResolvedChange, { kind: "page" | "section" }>;

const suggestionTarget = (change: Suggestion) =>
  change.kind === "page" ? `page.${change.field}` : `section:${change.sectionId}.${change.field}`;

/** Connecting Claude, needed once per person. */
function FirstTime() {
  const { t } = useTranslation("editor");
  return (
    <PanelDivision title={t("First time? Connect Claude once")}>
      <PanelNote as="div">
        <ol className="list-decimal space-y-1.5 pl-4">
          <li>
            {t("In Claude, open Settings, Connectors, Add custom connector, and paste this address:")}{" "}
            <span className="break-all font-medium text-chrome-ink">{connectorUrl()}</span>
          </li>
          <li>{t("Connect DataForSEO (Google and ChatGPT results) and Seltz (reading pages) the same way.")}</li>
          <li>{t("Set the tools of these connectors to “Always allow”, so Claude does not stop to ask.")}</li>
        </ol>
      </PanelNote>
    </PanelDivision>
  );
}

const yesNo = (t: T, answer: AiCitation | null): string | null =>
  answer === null ? null : !answer.answered ? t("no answer") : answer.citesUs ? t("yes") : t("no");

interface FoundProps {
  report: VisibilityReport;
  outcome: VisibilityOutcome;
}

/** The result in plain words: who finds the site today, and what only the owner can add. */
function HowPeopleFindYou({ report, outcome }: FoundProps) {
  const { t } = useTranslation("editor");
  const found = foundByNewCustomers(outcome);
  const totals = ([
    [t("On Google's first page"), found.google],
    [t("In ChatGPT's answers"), found.chatGpt],
    [t("In Claude's answers"), found.claude],
  ] as [string, FoundCount | null][]).flatMap(([label, count]) => (count ? [{ label, count }] : []));
  const byHand = report.changes.filter((change) => change.target === "manual");
  return (
    <>
      <PanelEyebrow>{t("How people find you")}</PanelEyebrow>
      {report.summary ? <PanelNote tone="strong">{report.summary}</PanelNote> : null}
      {totals.length > 0 ? <PanelNote>{t("When someone who does not know you searches, you show up:")}</PanelNote> : null}
      {totals.length > 0 ? (
        <dl className="space-y-1">
          {totals.map(({ label, count }) => (
            <div key={label} className="flex items-baseline justify-between gap-3">
              <dt><PanelNote as="span">{label}</PanelNote></dt>
              <dd className={cn(fieldLabelClass, "shrink-0")}>{t("{{found}} of {{asked}} searches", { found: count.found, asked: count.asked })}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <ul className="divide-y divide-chrome-line">
        {outcome.queries.map((query) => {
          const places = [
            query.google
              ? query.google.ownRank === null
                ? t("Google: not found")
                : t("Google: position {{rank}}", { rank: query.google.ownRank })
              : null,
            yesNo(t, query.chatGpt) && t("ChatGPT: {{answer}}", { answer: yesNo(t, query.chatGpt) }),
            yesNo(t, query.claude) && t("Claude: {{answer}}", { answer: yesNo(t, query.claude) }),
          ].filter(Boolean);
          return places.length > 0 ? (
            <li key={query.query} className="space-y-0.5 py-2 first:pt-0 last:pb-0">
              <p className={cn(fieldLabelClass, "break-words")}>
                {query.kind === "brand" ? t("{{query}} (your name)", { query: query.query }) : query.query}
              </p>
              <PanelNote>{places.join(" · ")}</PanelNote>
            </li>
          ) : null;
        })}
      </ul>
      <PanelNote>
        {t("Checked {{date}}. Google needs 3 to 4 weeks to show a change, so run it again then.", { date: report.checked_at })}
      </PanelNote>
      {byHand.length > 0 ? (
        <>
          <PanelEyebrow>{t("Only you can add this")}</PanelEyebrow>
          <ul className="space-y-2">
            {byHand.map((change, index) => (
              // The list is fixed once an answer is read, so its order is a stable identity.
              <li key={`${String(index)}:${change.title ?? ""}`}>
                <PanelNote tone="strong">{change.title ?? change.value}</PanelNote>
                {change.reason ? <PanelNote>{change.reason}</PanelNote> : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}

export function ImproveSeoPanel({ page, updatePage, updateSection, restoreDraftFields, onPublish, isPublishing, onChecked }: ImproveSeoPanelProps) {
  const { t } = useTranslation("editor");
  const run = useVisibilityRun(page.id);
  const { report, connector } = run;
  const checkedAt = report?.checked_at ?? null;
  useEffect(() => { onChecked?.(checkedAt); }, [onChecked, checkedAt]);

  const userId = useAuthStore((state) => state.user?.id);
  const { edits, publishedAt, upToDate, undo } = useDraftEdits(page.id, userId, restoreDraftFields, isPublishing, report);
  const fields = useMemo(() => fieldsByTarget(page), [page]);
  const { toReview, history } = useMemo(() => splitByPublish(edits, publishedAt, fields), [edits, publishedAt, fields]);

  const facts = useMemo(() => collectSiteFacts(page), [page]);
  const outcome = useMemo(
    () => (report ? evaluateReport(report, { baseUrl: facts.baseUrl, domain: facts.domain, name: facts.name }) : null),
    [report, facts],
  );
  // Changes a result only suggests: Claude could not edit the draft.
  const suggestions = useMemo(() => {
    if (!report || !outcome?.siteMatches) return [];
    return report.changes.flatMap((change): Suggestion[] => {
      const resolved = resolveChange(page, change);
      return (resolved.kind === "page" || resolved.kind === "section") && !isApplied(resolved) ? [resolved] : [];
    });
  }, [report, outcome, page]);
  // When "Apply all" was pressed: those changes wait for a publish newer than that. Kept in this
  // browser, so closing and reopening the group does not lose the Publish button.
  const [appliedAt, setAppliedAt] = useState<number | null>(() => loadAppliedAt(page.id));
  const applyAll = () => {
    // One press is one step of the editor's own Undo, however many fields it writes.
    createUndoGesture().run(() => {
      for (const change of suggestions) {
        if (change.kind === "page") updatePage({ [change.field]: change.value });
        else updateSection(change.sectionId, { [change.field]: change.value });
      }
    });
    const now = Date.now();
    storeAppliedAt(page.id, now);
    setAppliedAt(now);
    toast.success(t("All changes applied. Publish to put them online."));
  };

  const working = connector.startedAt !== null && !connector.stalled;
  // By what the draft holds, not by the log: the editor's own Undo can bring back a text undone here.
  const open = toReview.filter((edit) => draftEditState(edit, fields).kind !== "undone").length;
  const appliedWaits = appliedAt !== null && (publishedAt === null || Date.parse(publishedAt) < appliedAt);
  const toPublish = open > 0 || appliedWaits;
  // Changes are waiting: they come first, and starting another run steps back to the end.
  const reviewing = toPublish || suggestions.length > 0;
  const site = siteKeyOf(facts.baseUrl) || facts.domain;

  const askClaude = (quiet: boolean) => site ? (
    <AskClaude
      sentence={t("Improve the SEO of {{site}}", { site })}
      note={t("It takes a few minutes and at most 7 cents of search credit. Nothing goes online until you publish.")}
      next={t("The sentence is already typed in. Claude does the rest without asking, and the changes appear here.")}
      quiet={quiet}
    />
  ) : (
    <PanelCallout>
      {t("Set the site address first (Canonical URL, under Search engine optimization): Claude needs a site to look for.")}
    </PanelCallout>
  );

  return (
    <div className="space-y-3">
      {working || !reviewing ? (
        <>
          <PanelNote>
            {t("Claude checks how people find this website in Google and in AI assistants, and improves its texts. You look over the changes once and publish.")}
          </PanelNote>
          {working && connector.startedAt ? (
            <PanelCallout tone="info" role="status" lead={t("Claude is working on it")}>
              <p className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
                {t("Started at {{time}}. It takes a few minutes, and the changes appear here.", {
                  time: new Date(connector.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
                })}
              </p>
              <Button type="button" size="sm" variant="ghost" onClick={connector.stop}>
                {t("Stop waiting")}
              </Button>
            </PanelCallout>
          ) : (
            <>
              {connector.stalled ? (
                <PanelCallout>{t("Claude started but did not finish. Look at the chat in Claude, or start again here.")}</PanelCallout>
              ) : null}
              {askClaude(false)}
            </>
          )}
          {!report && edits.length === 0 ? <FirstTime /> : null}
        </>
      ) : null}

      {toReview.length > 0 ? (
        <>
          <PanelEyebrow>{t("Review the changes")}</PanelEyebrow>
          <PanelNote>{t("These are all the changes Claude made. They go online when you publish; undo any you do not want.")}</PanelNote>
          <ClaudeEditList edits={toReview} fields={fields} undo={undo} />
        </>
      ) : null}
      {suggestions.length > 0 ? (
        <>
          <PanelEyebrow>{t("Suggested changes")}</PanelEyebrow>
          <ul className="divide-y divide-chrome-line">
            {suggestions.map((change) => {
              const target = suggestionTarget(change);
              return (
                <ChangeLine key={target} label={draftTargetLabel(t, target, fields.get(target))} before={change.current} after={change.value} />
              );
            })}
          </ul>
          <Button type="button" size="sm" variant={toPublish ? "secondary" : "default"} className="w-full" onClick={applyAll}>{t("Apply all")}</Button>
        </>
      ) : null}
      {toPublish ? (
        <Button type="button" size="sm" className="w-full" disabled={isPublishing || working || !upToDate} onClick={onPublish}>
          {isPublishing
            ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
            : <Rocket className="mr-2 h-4 w-4" aria-hidden />}
          {isPublishing ? t("Publishing…") : t("Publish these changes")}
        </Button>
      ) : null}

      {report && outcome?.siteMatches ? <HowPeopleFindYou report={report} outcome={outcome} /> : null}

      {history.length > 0 ? (
        <PanelDivision title={t("Earlier changes by Claude")} summary={String(history.length)}>
          <ClaudeEditList edits={history} fields={fields} undo={undo} />
        </PanelDivision>
      ) : null}
      <VisibilityDetails facts={facts} report={report} outcome={outcome?.siteMatches ? outcome : null} />
      {reviewing && !working ? askClaude(true) : null}
    </div>
  );
}
