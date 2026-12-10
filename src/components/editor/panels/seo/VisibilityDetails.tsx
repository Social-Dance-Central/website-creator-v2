/**
 * @file VisibilityDetails.tsx
 * @description The closed "Details" section at the end of the Search & AI visibility panel, to read
 * and never to fill in: the 0-100 visibility score of Claude's last result with its parts, the
 * sites that show up for the same searches, what the home page does not say, and the checks on
 * every published page (`on-page-checks.ts`, which cost nothing and need no result).
 */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { PanelDivision } from "@/components/editor/shared/PanelDivision";
import { PanelEyebrow } from "@/components/editor/shared/PanelGroup";
import { PanelNote, panelNoteClass } from "@/components/editor/shared/PanelNote";
import { cn } from "@/lib/utils";
import { THIN_PAGE_WORDS, runOnPageChecks, type OnPageCheck } from "@/lib/editor/seo/on-page-checks";
import type { SiteFacts } from "@/lib/editor/seo/site-facts";
import type { VisibilityOutcome, VisibilityReport } from "@/lib/editor/seo/visibility-report";
import { SEOChecklist, type ChecklistItem } from "./SEOChecklist";
import { SEOScore } from "./SEOScore";

/** The panel's wording for one page check: what it checks, and what to do when it is not met. */
function checkWording(t: TFunction<"editor">, check: OnPageCheck): { label: string; hint: string } {
  const n = check.count ?? 0;
  switch (check.id) {
    case "brand-in-title":
      return {
        label: t("The home page title names the business"),
        hint: t("Put the business name in the title in Google, under Search engine optimization"),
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

const STATUS: Record<OnPageCheck["status"], ChecklistItem["status"]> = { pass: "pass", warn: "warning", fail: "fail" };

interface VisibilityDetailsProps {
  facts: SiteFacts;
  /** The last result and what it comes to; null while there is none for this website. */
  report: VisibilityReport | null;
  outcome: VisibilityOutcome | null;
}

export function VisibilityDetails({ facts, report, outcome }: VisibilityDetailsProps) {
  const { t } = useTranslation("editor");
  const checks = useMemo(() => runOnPageChecks(facts), [facts]);
  const open = checks.filter((check) => check.status !== "pass").length;
  const missing = outcome ? (report?.agent_view?.missing ?? []) : [];
  return (
    <PanelDivision title={t("Details")} summary={open > 0 ? t("{{n}} to improve", { n: open }) : t("All good")}>
      <div className="space-y-3">
        {outcome && outcome.score !== null ? (
          <>
            <PanelEyebrow>{t("Visibility score")}</PanelEyebrow>
            <SEOScore
              score={outcome.score}
              categories={[
                { label: t("Google ranking"), score: outcome.parts.google.points, max: outcome.parts.google.max },
                { label: t("Cited by AI answers"), score: outcome.parts.ai.points, max: outcome.parts.ai.max },
                { label: t("Readable by an assistant"), score: outcome.parts.reading.points, max: outcome.parts.reading.max },
              ].filter((part) => part.max > 0)}
            />
            {report?.google_location ? (
              <PanelNote>{t("Google was searched from {{place}}.", { place: report.google_location })}</PanelNote>
            ) : null}
          </>
        ) : null}
        {outcome && outcome.competitors.length > 0 ? (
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
              {missing.map((fact) => <li key={fact}>{fact}</li>)}
            </ul>
          </>
        ) : null}
        <PanelEyebrow>{t("Checks on your pages")}</PanelEyebrow>
        <SEOChecklist items={checks.map((check) => ({ status: STATUS[check.status], ...checkWording(t, check) }))} />
      </div>
    </PanelDivision>
  );
}
