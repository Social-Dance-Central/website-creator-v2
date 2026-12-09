/**
 * @file VisibilityCheckPanel.tsx
 * @description Body of Analytics → "Search & AI visibility": finds out where the site shows up
 * when people search or ask an AI assistant, and what to change. The work is split so the paid
 * part stays small:
 * 1. the editor checks what the page publishes (`site-facts.ts`, `on-page-checks.ts`): free;
 * 2. the check goes to Claude, which has the Seltz search tools connected: one paid search per
 *    line of "Searches", one more for the index, one page read. "Send to Claude" stores the
 *    check for the editor's own connector (`use-visibility-connector.ts`, server/web/mcp) and
 *    the answer comes back by itself; without the connector the owner copies the prompt
 *    (`visibility-prompt.ts`) into Claude and pastes the answer back;
 * 3. `visibility-report.ts` validates the answer and computes the ranks, the competitors and
 *    the 0-100 score with fixed rules;
 * 4. each proposed change is shown as current text → proposed text with an Apply button
 *    (`visibility-apply.ts`); applying is an ordinary edit that still needs Save and Publish.
 * Before step 2, "Search setup" shows the site name, focus keyword and other search phrases the
 * searches come from, says what is wrong with them (`search-setup.ts`), and, with the connector,
 * lets the owner ask Claude to review them for free; Claude's proposal comes back here with the
 * same Apply rows (`use-search-setup-proposal.ts`).
 * Nothing here calls a model. The edited search list is kept in this browser only
 * (`visibility-storage.ts`); the last answer is kept there too, and a check sent to Claude also
 * lives in `page_visibility_checks` until its answer is taken over.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Check, ClipboardPaste, Copy, ExternalLink, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FieldRow, fieldLabelClass } from "@/components/editor/shared/FieldRow";
import { PanelEyebrow } from "@/components/editor/shared/PanelGroup";
import { PanelNote, panelNoteClass } from "@/components/editor/shared/PanelNote";
import { PanelCallout } from "@/components/editor/shared/PanelCallout";
import { cn } from "@/lib/utils";
import { SEOScore, type SEOScoreCategory } from "./SEOScore";
import { SEOChecklist } from "./SEOChecklist";
import { collectSiteFacts } from "@/lib/editor/seo/site-facts";
import { THIN_PAGE_WORDS, runOnPageChecks, type OnPageCheck } from "@/lib/editor/seo/on-page-checks";
import { MAX_QUERIES, MAX_QUERY_LENGTH, SEARCH_COUNTRIES, defaultCountry, estimateCost, overlongQueryLines, parseQueryLines, suggestQueries } from "@/lib/editor/seo/visibility-queries";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { buildVisibilityPrompt, canBuildPrompt } from "@/lib/editor/seo/visibility-prompt";
import {
  evaluateReport,
  parseVisibilityReport,
  siteKeyOf,
  type ParseResult,
  type ReportChange,
  type AiCitation,
  type VisibilityOutcome,
  type VisibilityReport,
} from "@/lib/editor/seo/visibility-report";
import {
  isApplied,
  resolveChange,
  type ChangeProblem,
  type PageTargetField,
  type ResolvedChange,
} from "@/lib/editor/seo/visibility-apply";
import { loadStoredCountry, loadStoredQueries, storeCountry, storeQueries } from "@/lib/editor/seo/visibility-storage";
import { connectorUrl, isConnectorAvailable } from "@/lib/editor/seo/visibility-connector";
import { useVisibilityReport } from "@/hooks/editor/use-visibility-report";
import { useVisibilityConnector } from "@/hooks/editor/use-visibility-connector";
import { useSearchSetupProposal } from "@/hooks/editor/use-search-setup-proposal";
import { findingsOf, proposalChanges } from "@/lib/editor/seo/search-setup";
import type { SetupFinding } from "@shared/search-setup";
import { ClaudeChanges, type RestoreDraftFields } from "./ClaudeChanges";
import type { SiteFacts } from "@/lib/editor/seo/site-facts";
import type { Page, Section } from "@/types";
import type { UpdatePage } from "@/store";

export type UpdateSection = (sectionId: string, updates: Partial<Omit<Section, "type" | "id">>) => void;

export interface VisibilityCheckPanelProps {
  page: Page;
  updatePage: UpdatePage;
  updateSection: UpdateSection;
  /** Writes old values back for the "Changed by Claude" list's Undo (editor store `restoreDraftFields`). */
  restoreDraftFields: RestoreDraftFields;
  /** Told the date of the page's answer whenever it changes (null: none), for the group's summary. */
  onChecked?: (date: string | null) => void;
}

type T = TFunction<"editor">;

/** The panel's wording for one on-page check: what it checks, and what to do when it is not met. */
function checkWording(t: T, check: OnPageCheck): { label: string; hint: string } {
  const n = check.count ?? 0;
  switch (check.id) {
    case "site-address":
      return { label: t("The site address is set"), hint: t("Set the Canonical URL: without it the site publishes no sitemap") };
    case "indexable":
      return { label: t("Search engines may index the site"), hint: t("Indexing is switched off under Search engine crawling") };
    case "focus-keyword":
      return { label: t("A focus keyword is set"), hint: t("Set the search phrase you want to be found for") };
    case "home-description":
      return {
        label: t("The home page has a meta description of 70 to 160 characters"),
        hint: n > 0 ? t("It is {{n}} characters long", { n }) : t("Write a meta description"),
      };
    case "brand-in-title":
      return {
        label: t("The home page title names the business"),
        hint: t("The home page headline is also its title tag: put the business name in it"),
      };
    case "business-identity":
      return {
        label: t("Business details are published for search engines"),
        hint: t("Fill in the business name, a phone or email and the address in the footer details"),
      };
    case "faq":
      return {
        label: t("The site answers common questions"),
        hint: t("Add an Accordion Q&A section with at least 3 questions"),
      };
    case "thin-pages":
      return {
        label: t("Every page has enough text"),
        hint:
          n === 1
            ? t("1 page has fewer than {{words}} words", { words: THIN_PAGE_WORDS })
            : t("{{n}} pages have fewer than {{words}} words", { n, words: THIN_PAGE_WORDS }),
      };
    case "duplicate-titles":
      return { label: t("Every page has its own title"), hint: t("{{n}} pages share a title with another page", { n }) };
    case "duplicate-descriptions":
      return {
        label: t("Every page has its own description"),
        hint: t("{{n}} pages share a description: give sub-pages their own under Pages, Advanced SEO", { n }),
      };
    case "image-alt":
      return {
        label: t("Images have alt text"),
        hint: n === 1 ? t("1 image has no alt text") : t("{{n}} images have no alt text", { n }),
      };
  }
}

function pageFieldLabel(t: T, field: PageTargetField): string {
  switch (field) {
    case "seo_description":
      return t("Meta description");
    case "title":
      return t("Home page headline");
    case "tagline":
      return t("Home page tagline");
    case "seo_title":
      return t("Site name");
    case "og_title":
      return t("Social title");
    case "og_description":
      return t("Social description");
    case "focus_keyword":
      return t("Focus keyword");
    case "seo_keywords":
      return t("Other search phrases");
    case "business_description":
      return t("Business description");
  }
}

function problemText(t: T, problem: ChangeProblem, max?: number): string {
  switch (problem) {
    case "unknown-target":
      return t("It names a field the editor does not change this way");
    case "missing-value":
      return t("It has no text");
    case "too-long":
      return t("Its text is over the {{max}} character limit", { max });
    case "unknown-section":
      return t("Its section is no longer on the page");
  }
}

function parseErrorText(t: T, result: Extract<ParseResult, { ok: false }>): string {
  switch (result.problem) {
    case "empty":
      return t("Paste Claude's answer first");
    case "no-json":
      return t("There is no result block in this text. Paste Claude's whole answer, including the part in braces");
    case "bad-json":
      return t("The result block is cut off or damaged. Copy the whole answer again");
    case "bad-shape":
      return t("This is not a visibility result: {{details}}", { details: result.details.join("; ") });
  }
}

function changeTitle(t: T, resolved: ResolvedChange, change: ReportChange): string {
  switch (resolved.kind) {
    case "page":
      return pageFieldLabel(t, resolved.field);
    case "section":
      return resolved.field === "label"
        ? t("Heading of “{{section}}”", { section: resolved.sectionLabel })
        : t("Subtitle of “{{section}}”", { section: resolved.sectionLabel });
    case "manual":
      return resolved.title || t("To do by hand");
    case "invalid":
      return change.target;
  }
}

interface ChangeRowProps {
  change: ReportChange;
  resolved: ResolvedChange;
  canApply: boolean;
  onApply: () => void;
}

function ChangeRow({ change, resolved, canApply, onApply }: ChangeRowProps) {
  const { t } = useTranslation("editor");
  const editable = resolved.kind === "page" || resolved.kind === "section";
  const applied = isApplied(resolved);
  return (
    <li className="space-y-1 py-2.5 first:pt-0 last:pb-0">
      <p className={fieldLabelClass}>{changeTitle(t, resolved, change)}</p>
      {editable ? (
        <>
          {resolved.current && !applied ? (
            <PanelNote className="line-through">{resolved.current}</PanelNote>
          ) : null}
          <PanelNote tone="strong">{resolved.value}</PanelNote>
        </>
      ) : null}
      {resolved.kind === "invalid" ? (
        <PanelNote tone="danger">{problemText(t, resolved.problem, resolved.max)}</PanelNote>
      ) : null}
      {change.reason ? <PanelNote>{change.reason}</PanelNote> : null}
      {editable ? (
        applied ? (
          <PanelNote tone="strong" className="flex items-center gap-1">
            <Check className="h-3.5 w-3.5" aria-hidden />
            {t("Applied")}
          </PanelNote>
        ) : (
          <Button type="button" size="sm" variant="secondary" disabled={!canApply} onClick={onApply}>
            {t("Apply")}
          </Button>
        )
      ) : null}
      {resolved.kind === "manual" ? <PanelNote tone="strong">{t("To do by hand")}</PanelNote> : null}
    </li>
  );
}

function findingText(t: T, finding: SetupFinding): string {
  switch (finding) {
    case "no-focus-keyword":
      return t("There is no focus keyword.");
    case "focus-keyword-has-name":
      return t("The focus keyword contains the business name, so it only tells you whether people who already know you find you.");
    case "no-keywords":
      return t("There are no other search phrases, so the check barely measures how new customers find you.");
    case "keywords-have-name":
      return t("Some other search phrases contain the business name; the check skips them.");
    case "site-name-differs":
      return t("The site name is not the business name. Search engines read it as the name of the business.");
  }
}

interface SearchSetupProps {
  page: Page;
  facts: SiteFacts;
  connectorOn: boolean;
  onApply: (resolved: ResolvedChange) => void;
}

/** The site name, focus keyword and other phrases the searches come from, and Claude's free review of them. */
function SearchSetup({ page, facts, connectorOn, onApply }: SearchSetupProps) {
  const { t } = useTranslation("editor");
  const review = useSearchSetupProposal(page.id);
  const findings = findingsOf(page, facts);
  // The address when it is set; otherwise the slug or id, which get_search_setup also takes.
  const site = siteKeyOf(facts.baseUrl) || facts.domain || page.slug || page.id;
  const askSentence = t("Review the search setup for {{site}}", { site });
  const current = [
    { label: t("Site name"), value: (page.seo_title ?? "").trim() },
    { label: t("Focus keyword"), value: facts.focusKeyword },
    { label: t("Other search phrases"), value: facts.keywords.join(", ") },
  ];
  const copySentence = () => {
    review.watch();
    void navigator.clipboard.writeText(askSentence).then(
      () => { toast.success(t("Copied. Paste it into Claude.")); },
      () => { toast.error(t("Could not copy. Select the sentence and copy it by hand.")); },
    );
  };
  const remove = () => {
    void review.remove().catch(() => { toast.error(t("The proposal could not be removed. Try again.")); });
  };
  const changes = review.stored ? proposalChanges(review.stored.proposal) : [];

  return (
    <>
      <PanelEyebrow>{t("Search setup")}</PanelEyebrow>
      <PanelNote>
        {t("The searches come from these fields: one for the business name, one for the focus keyword and for each other phrase. Set them up first.")}
      </PanelNote>
      <dl className="space-y-1">
        {current.map((entry) => (
          <div key={entry.label}>
            <dt className={fieldLabelClass}>{entry.label}</dt>
            <dd><PanelNote tone={entry.value ? "strong" : undefined}>{entry.value || t("(empty)")}</PanelNote></dd>
          </div>
        ))}
      </dl>
      {findings.length > 0 ? (
        <PanelCallout lead={t("Review these before running the check")}>
          <ul className="list-disc space-y-0.5 pl-4">
            {findings.map((finding) => <li key={finding}>{findingText(t, finding)}</li>)}
          </ul>
        </PanelCallout>
      ) : null}
      {connectorOn ? (
        <PanelCallout tone="info" lead={t("Ask Claude to review it, for free")}>
          <p>{t("In a Claude chat with the Social Dance Central connector on, send the sentence below. Claude runs no paid searches for this; its proposal appears here.")}</p>
          <p className="rounded-md border border-chrome-line bg-chrome-surface-2 px-2 py-1.5 font-medium">{askSentence}</p>
          <div className="flex flex-wrap gap-2">
            <a
              href={`https://claude.ai/new?q=${encodeURIComponent(askSentence)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(buttonVariants({ size: "sm" }))}
              onClick={() => {
                review.watch();
                void navigator.clipboard.writeText(askSentence).catch(() => undefined);
              }}
            >
              <ExternalLink className="mr-2 h-4 w-4" aria-hidden />
              {t("Open Claude for the review")}
            </a>
            <Button type="button" size="sm" variant="secondary" onClick={copySentence}>
              <Copy className="mr-2 h-4 w-4" aria-hidden />
              {t("Copy the review sentence")}
            </Button>
          </div>
          {review.watching ? (
            <p role="status" className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
              {t("Waiting for Claude's proposal…")}
              <Button type="button" size="sm" variant="ghost" onClick={review.stopWatching}>
                {t("Stop waiting")}
              </Button>
            </p>
          ) : null}
        </PanelCallout>
      ) : null}
      {review.stored ? (
        <>
          <PanelEyebrow>{t("Claude's proposal")}</PanelEyebrow>
          <PanelNote>
            {t("Proposed on {{date}}.", { date: new Date(review.stored.proposedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) })}
          </PanelNote>
          {review.stored.proposal.summary ? <PanelNote tone="strong">{review.stored.proposal.summary}</PanelNote> : null}
          {changes.length > 0 ? (
            <ul className="divide-y divide-chrome-line">
              {changes.map((change) => {
                const resolved = resolveChange(page, change);
                return (
                  <ChangeRow key={change.target} change={change} resolved={resolved} canApply onApply={() => { onApply(resolved); }} />
                );
              })}
            </ul>
          ) : (
            <PanelNote>{t("Claude found nothing to change.")}</PanelNote>
          )}
          <Button type="button" size="sm" variant="ghost" onClick={remove}>
            {t("Remove this proposal")}
          </Button>
        </>
      ) : null}
    </>
  );
}

interface ResultProps {
  page: Page;
  report: VisibilityReport;
  outcome: VisibilityOutcome;
  onApply: (resolved: ResolvedChange) => void;
  onRemove: () => void;
}

function VisibilityResult({ page, report, outcome, onApply, onRemove }: ResultProps) {
  const { t } = useTranslation("editor");
  const categories: SEOScoreCategory[] = [
    { label: t("In the index"), score: outcome.parts.index.points, max: outcome.parts.index.max },
    { label: t("Found by name"), score: outcome.parts.brand.points, max: outcome.parts.brand.max },
    { label: t("Found by keyword"), score: outcome.parts.keywords.points, max: outcome.parts.keywords.max },
    { label: t("Readable by an assistant"), score: outcome.parts.reading.points, max: outcome.parts.reading.max },
    { label: t("Google ranking"), score: outcome.parts.google.points, max: outcome.parts.google.max },
    { label: t("Cited by AI answers"), score: outcome.parts.ai.points, max: outcome.parts.ai.max },
  ].filter((category) => category.max > 0);
  const aiText = (answer: AiCitation | null, notShown: string) =>
    answer === null ? null : !answer.answered ? notShown : answer.citesUs ? t("cites you") : t("does not cite you");
  const missing = report.agent_view?.missing ?? [];

  return (
    <>
      <PanelEyebrow>{t("Result")}</PanelEyebrow>
      {!outcome.siteMatches ? (
        <PanelCallout tone="danger" role="alert">
          {t("This answer is for another site ({{site}}), not this page's. Its changes cannot be applied here.", {
            site: report.site,
          })}
        </PanelCallout>
      ) : null}
      <SEOScore score={outcome.score} categories={categories} />
      <PanelNote>
        {t("Checked {{date}} in the Seltz index. Other search engines and assistants keep their own.", {
          date: report.checked_at,
        })}
      </PanelNote>
      {report.summary ? <PanelNote tone="strong">{report.summary}</PanelNote> : null}
      {outcome.indexedPages === 0 ? (
        <PanelCallout>
          {t("None of the site's pages are in this index. An assistant that searches it can only repeat what other sites say about the business.")}
        </PanelCallout>
      ) : null}
      {report.agent_view?.fetched === false ? (
        <PanelCallout>
          {t("The home page could not be loaded during the check. Make sure the site is published and can be reached.")}
        </PanelCallout>
      ) : null}
      {outcome.blockedAnswerBots.length > 0 ? (
        <PanelCallout tone="danger" lead={t("The site's robots.txt blocks search and answer crawlers")}>
          <p>
            {t("{{bots}}: the search engines and assistants behind them cannot read the site.", {
              bots: outcome.blockedAnswerBots.join(", "),
            })}
          </p>
        </PanelCallout>
      ) : null}
      {outcome.blockedOtherBots.length > 0 ? (
        <PanelNote>
          {t("The site's robots.txt keeps out the crawlers that collect text to train AI models ({{bots}}). Search and answer crawlers are not affected.", {
            bots: outcome.blockedOtherBots.join(", "),
          })}
        </PanelNote>
      ) : null}

      <PanelEyebrow>{t("Searches")}</PanelEyebrow>
      {report.google_location ? (
        <PanelNote>{t("Google was searched from {{place}}.", { place: report.google_location })}</PanelNote>
      ) : null}
      <ul className="divide-y divide-chrome-line">
        {outcome.queries.map((query) => (
          <li key={query.query} className="space-y-0.5 py-2 first:pt-0 last:pb-0">
            <div className="flex items-baseline justify-between gap-3">
              <span className={cn(fieldLabelClass, "min-w-0 break-words")}>{query.query}</span>
              {query.google ? (
                <PanelNote as="span" tone={query.google.ownRank === null ? "danger" : "strong"} className="shrink-0 font-semibold">
                  {query.google.ownRank !== null
                    ? t("Google: position {{rank}}", { rank: query.google.ownRank })
                    : query.google.checked === 0
                      ? t("Google: no results")
                      : t("Google: not in the first {{n}}", { n: query.google.checked })}
                </PanelNote>
              ) : (
                <PanelNote as="span" tone={query.ownRank === null ? "danger" : "strong"} className="shrink-0 font-semibold">
                  {query.ownRank === null
                    ? t("Not in the first {{n}}", { n: query.checked })
                    : t("Position {{rank}}", { rank: query.ownRank })}
                </PanelNote>
              )}
            </div>
            {query.google || query.aiOverview || query.chatGpt || query.claude ? (
              <ul className={cn(panelNoteClass(), "space-y-0.5")}>
                {[
                  [t("Google AI Overview"), aiText(query.aiOverview, t("not shown"))],
                  [t("ChatGPT"), aiText(query.chatGpt, t("no answer"))],
                  [t("Claude"), aiText(query.claude, t("no answer"))],
                  [t("AI agents' index (Seltz)"), query.ownRank !== null ? t("position {{rank}}", { rank: query.ownRank }) : query.checked === 0 ? t("no results") : t("not in the first {{n}}", { n: query.checked })],
                ].flatMap(([source, text]) => (text ? [
                  <li key={source} className="flex justify-between gap-3">
                    <span>{source}</span>
                    <span className="shrink-0 font-medium">{text}</span>
                  </li>,
                ] : []))}
              </ul>
            ) : null}
            {query.mentions.length > 0 ? (
              <PanelNote>
                {t("Other sites about you: {{sites}}", {
                  sites: query.mentions.map((mention) => `${mention.host} (${String(mention.rank)})`).join(", "),
                })}
              </PanelNote>
            ) : null}
          </li>
        ))}
      </ul>

      {outcome.competitors.length > 0 ? (
        <>
          <PanelEyebrow>{t("Who shows up for these searches")}</PanelEyebrow>
          <ul className={cn(panelNoteClass("strong"), "space-y-0.5")}>
            {outcome.competitors.map((competitor) => (
              <li key={competitor.host} className="flex justify-between gap-3">
                <span className="min-w-0 break-all">{competitor.host}</span>
                <span className="shrink-0 text-chrome-ink-3">
                  {competitor.appearances === 1
                    ? t("1 result, position {{rank}}", { rank: competitor.bestRank })
                    : t("{{n}} results, best position {{rank}}", { n: competitor.appearances, rank: competitor.bestRank })}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {missing.length > 0 ? (
        <>
          <PanelEyebrow>{t("Not stated on the home page")}</PanelEyebrow>
          <ul className={cn(panelNoteClass("strong"), "list-disc space-y-0.5 pl-4")}>
            {missing.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        </>
      ) : null}

      <PanelEyebrow>{t("Proposed changes")}</PanelEyebrow>
      {report.changes.length > 0 ? (
        <ul className="divide-y divide-chrome-line">
          {report.changes.map((change, index) => {
            const resolved = resolveChange(page, change);
            return (
              <ChangeRow
                // The list is fixed once an answer is read, so its order is a stable identity.
                key={`${String(index)}:${change.target}`}
                change={change}
                resolved={resolved}
                canApply={outcome.siteMatches}
                onApply={() => { onApply(resolved); }}
              />
            );
          })}
        </ul>
      ) : (
        <PanelNote>{t("The answer proposes no changes.")}</PanelNote>
      )}
      <Button type="button" size="sm" variant="ghost" onClick={onRemove}>
        {t("Remove this result")}
      </Button>
    </>
  );
}

export function VisibilityCheckPanel({ page, updatePage, updateSection, restoreDraftFields, onChecked }: VisibilityCheckPanelProps) {
  const { t, i18n } = useTranslation("editor");
  const [report, setReport] = useVisibilityReport(page.id);
  const checkedAt = report?.checked_at ?? null;
  useEffect(() => { onChecked?.(checkedAt); }, [onChecked, checkedAt]);
  const facts = useMemo(() => collectSiteFacts(page), [page]);
  const checks = useMemo(() => runOnPageChecks(facts), [facts]);
  const suggested = useMemo(() => suggestQueries(facts).map((query) => query.query).join("\n"), [facts]);
  // null = the owner has not edited the list, so it follows the page's name and keywords.
  const [ownQueries, setOwnQueries] = useState<string | null>(() => loadStoredQueries(page.id));
  // The country Google and ChatGPT are asked from: the owner's choice, or the site language's country.
  const [ownCountry, setOwnCountry] = useState<string | null>(() => loadStoredCountry(page.id));
  const country = ownCountry ?? defaultCountry(facts.language);
  const countryNames = useMemo(() => {
    try {
      return new Intl.DisplayNames([i18n.language], { type: "region" });
    } catch {
      return null;
    }
  }, [i18n.language]);
  const [answer, setAnswer] = useState("");
  const [answerError, setAnswerError] = useState<string | undefined>(undefined);

  const queriesText = ownQueries ?? suggested;
  const queries = parseQueryLines(queriesText, facts);
  const cost = estimateCost(queries.length);
  // The prompt asks for every search word for word, so one longer than an answer may carry blocks both ways of running it.
  const overlong = overlongQueryLines(queriesText);
  const ready = canBuildPrompt(facts, queries) && overlong.length === 0;
  const findings = checks.filter((check) => check.status !== "pass");
  const outcome = report ? evaluateReport(report, { baseUrl: facts.baseUrl, domain: facts.domain, name: facts.name }) : null;

  const changeQueries = (text: string) => {
    // An emptied box, or the suggested list typed back, is not kept: after a reload the list
    // follows the page's name and keywords again. An empty box stays empty while it is edited.
    const pinned = text.trim() !== "" && text !== suggested;
    setOwnQueries(text === suggested ? null : text);
    storeQueries(page.id, pinned ? text : null);
  };

  // An answer that Claude handed in through the connector (now, or while the editor was closed).
  const adoptAnswer = useCallback((answered: VisibilityReport) => {
    setReport(answered);
    toast.success(t("Claude's result has arrived."));
  }, [setReport, t]);
  const connector = useVisibilityConnector(page.id, adoptAnswer);
  // Send to Claude only where the editor serves the connector; until then, copy and paste only.
  const [connectorOn, setConnectorOn] = useState(false);
  useEffect(() => {
    let current = true;
    void isConnectorAvailable().then((available) => { if (current) setConnectorOn(available); });
    return () => { current = false; };
  }, []);

  const promptFor = (delivery: "paste" | "connector", checkId?: string) => buildVisibilityPrompt({
    page,
    facts,
    checks,
    queries,
    today: new Date().toISOString().slice(0, 10),
    delivery,
    checkId,
    country,
  });

  // What the person says to Claude; host and path, so a site under a shared host is named in full.
  const askSentence = t("Run the visibility check for {{site}}", { site: siteKeyOf(facts.baseUrl) || facts.domain });
  // Opening Claude also copies the sentence, in case Claude does not fill it in.
  const copyQuietly = () => { void navigator.clipboard.writeText(askSentence).catch(() => undefined); };
  const copySentence = () => {
    void navigator.clipboard.writeText(askSentence).then(
      () => { toast.success(t("Copied. Paste it into Claude.")); },
      () => { toast.error(t("Could not copy. Select the sentence and copy it by hand.")); },
    );
  };

  const sendToClaude = () => {
    // A new id for every send: Claude hands it back, so an answer to an earlier send is refused.
    const checkId = crypto.randomUUID();
    void connector.send(facts.baseUrl, promptFor("connector", checkId), checkId);
  };

  const copyPrompt = () => {
    void navigator.clipboard.writeText(promptFor("paste")).then(
      () => { toast.success(t("Prompt copied. Paste it into Claude.")); },
      () => { toast.error(t("Couldn't copy to the clipboard")); },
    );
  };

  const readAnswer = () => {
    const result = parseVisibilityReport(answer);
    if (!result.ok) {
      setAnswerError(parseErrorText(t, result));
      return;
    }
    setAnswerError(undefined);
    setAnswer("");
    setReport(result.report);
  };

  const applyChange = (resolved: ResolvedChange) => {
    if (resolved.kind === "page") updatePage({ [resolved.field]: resolved.value });
    else if (resolved.kind === "section") updateSection(resolved.sectionId, { [resolved.field]: resolved.value });
    else return;
    toast.success(t("Change applied. Save and publish to put it on the site."));
  };

  return (
    <div className="space-y-3">
      <PanelNote>
        {t("Find out where the site shows up when people search or ask an AI assistant, and what to change. The editor checks the pages for free; Claude then runs a few paid searches with Seltz.")}
      </PanelNote>

      <PanelEyebrow>{t("Checked by the editor")}</PanelEyebrow>
      {findings.length > 0 ? (
        <SEOChecklist
          translated
          items={findings.map((check) => ({
            ...checkWording(t, check),
            status: check.status === "warn" ? "warning" : "fail",
          }))}
        />
      ) : null}
      <PanelNote>
        {t("{{passed}} of {{total}} checks passed.", { passed: checks.length - findings.length, total: checks.length })}
      </PanelNote>

      <SearchSetup page={page} facts={facts} connectorOn={connectorOn} onApply={applyChange} />

      <ClaudeChanges page={page} restore={restoreDraftFields} />

      <PanelEyebrow>{t("Ask Claude")}</PanelEyebrow>
      <FieldRow
        label={t("Searches")}
        htmlFor="visibility-queries"
        help={t("One per line, {{max}} at most. Each line is one paid search.", { max: MAX_QUERIES })}
        error={overlong.length > 0
          ? t("Line {{lines}} is longer than {{max}} characters. Shorten it to run the check.", { lines: overlong.join(", "), max: MAX_QUERY_LENGTH })
          : undefined}
      >
        <Textarea
          id="visibility-queries"
          rows={5}
          value={queriesText}
          onChange={(event) => { changeQueries(event.target.value); }}
        />
      </FieldRow>
      {ownQueries !== null && ownQueries !== suggested ? (
        <PanelCallout lead={t("You edited this list by hand")}>
          <p>{t("It no longer follows the search setup: a change to the focus keyword or the other search phrases does not reach these searches.")}</p>
          <Button type="button" size="sm" variant="secondary" onClick={() => { changeQueries(suggested); }}>
            {t("Use the searches from the search setup")}
          </Button>
        </PanelCallout>
      ) : null}
      {facts.domain === "" ? (
        <PanelCallout>
          {t("Set the site address first (Canonical URL, under Search engine optimization): the check needs a site to look for.")}
        </PanelCallout>
      ) : null}
      <FieldRow
        label={t("Country for the searches")}
        htmlFor="visibility-country"
        help={t("Google and ChatGPT are asked from here, in the site's city when it has one.")}
      >
        <Select
          value={country}
          onValueChange={(value) => {
            if (!value) return;
            setOwnCountry(value);
            storeCountry(page.id, value);
          }}
        >
          <SelectTrigger id="visibility-country">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[...new Set([country, ...SEARCH_COUNTRIES])].map((code) => (
              <SelectItem key={code} value={code}>{countryNames?.of(code) ?? code}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FieldRow>
      <PanelNote>
        {t("{{searches}} searches and 1 page read: about {{cents}} cents of Seltz credit.", {
          searches: cost.searches,
          cents: Math.ceil(cost.usd * 100),
        })}{" "}
        {t("Google and ChatGPT for all {{n}} searches: about {{cents}} cents of DataForSEO credit in total.", {
          n: queries.length,
          cents: Math.ceil(cost.dataForSeoUsd * 100),
        })}
      </PanelNote>
      {connectorOn ? (
        <Button type="button" size="sm" className="w-full" disabled={!ready || connector.state !== "idle"} onClick={sendToClaude}>
          {connector.state === "sending"
            ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
            : <Send className="mr-2 h-4 w-4" aria-hidden />}
          {t("Send to Claude")}
        </Button>
      ) : null}
      {connectorOn && connector.failed ? (
        <PanelCallout tone="danger" role="alert">{t("The check could not be sent. Try again.")}</PanelCallout>
      ) : null}
      {connectorOn && connector.state === "waiting" ? (
        connector.pickedUpAt ? (
          <PanelCallout tone="info" lead={t("Claude is running the check")}>
            <p className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
              {t("Claude picked it up at {{time}}. The result appears here when it finishes, usually within a few minutes.", {
                time: new Date(connector.pickedUpAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
              })}
            </p>
            <Button type="button" size="sm" variant="ghost" onClick={connector.stop}>
              {t("Stop waiting")}
            </Button>
          </PanelCallout>
        ) : (
          <PanelCallout tone="info" lead={t("Now ask Claude to run it")}>
            <p>{t("The check is ready, but Claude only starts when you ask. In a Claude chat with the Social Dance Central and Seltz connectors on, send:")}</p>
            <p className="rounded-md border border-chrome-line bg-chrome-surface-2 px-2 py-1.5 font-medium">{askSentence}</p>
            <div className="flex flex-wrap gap-2">
              {/* The desktop app's documented deep link: it opens a new chat with the sentence typed in. */}
              <a
                href={`claude://claude.ai/new?q=${encodeURIComponent(askSentence)}`}
                className={cn(buttonVariants({ size: "sm" }))}
                onClick={copyQuietly}
              >
                <ExternalLink className="mr-2 h-4 w-4" aria-hidden />
                {t("Open in the Claude app")}
              </a>
              <Button type="button" size="sm" variant="secondary" onClick={copySentence}>
                <Copy className="mr-2 h-4 w-4" aria-hidden />
                {t("Copy the sentence")}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={connector.stop}>
                {t("Stop waiting")}
              </Button>
            </div>
            <p>
              <a
                href={`https://claude.ai/new?q=${encodeURIComponent(askSentence)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2"
                onClick={copyQuietly}
              >
                {t("No Claude app? Open claude.ai in the browser")}
              </a>
            </p>
            {connector.notAskedYet ? (
              <p role="status">
                {t("Claude has not asked for the check yet. In the chat, open the + menu and check that the Social Dance Central connector is on, then send the sentence again.")}
              </p>
            ) : null}
          </PanelCallout>
        )
      ) : null}
      {connectorOn ? (
        <>
          <PanelNote>
            {t("First time? In Claude, add a custom connector with this address: {{url}}", { url: connectorUrl() })}
          </PanelNote>
          <PanelEyebrow>{t("Or by copy and paste")}</PanelEyebrow>
        </>
      ) : null}
      <Button type="button" size="sm" variant="secondary" className="w-full" disabled={!ready} onClick={copyPrompt}>
        <Copy className="mr-2 h-4 w-4" aria-hidden />
        {t("Copy the prompt for Claude")}
      </Button>
      <PanelNote>
        {t("Paste the prompt into Claude with the Seltz connector on, then paste Claude's answer below.")}
      </PanelNote>

      <FieldRow label={t("Claude's answer")} htmlFor="visibility-answer" error={answerError}>
        <Textarea
          id="visibility-answer"
          rows={4}
          className="max-h-48"
          value={answer}
          placeholder={t("Paste the whole answer here")}
          onChange={(event) => {
            setAnswer(event.target.value);
            setAnswerError(undefined);
          }}
        />
      </FieldRow>
      <Button type="button" size="sm" variant="secondary" className="w-full" disabled={!answer.trim()} onClick={readAnswer}>
        <ClipboardPaste className="mr-2 h-4 w-4" aria-hidden />
        {t("Read the answer")}
      </Button>

      {report && outcome ? (
        <VisibilityResult
          page={page}
          report={report}
          outcome={outcome}
          onApply={applyChange}
          onRemove={() => { setReport(null); }}
        />
      ) : null}
    </div>
  );
}
