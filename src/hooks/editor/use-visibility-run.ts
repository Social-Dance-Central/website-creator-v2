/**
 * @file use-visibility-run.ts
 * @description `useVisibilityRun`: everything the Search & AI visibility panel knows about the
 * page's last result and the run in progress: the stored result, and the Claude connector's hook
 * that hands over a new one (announced with a toast).
 */
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import type { VisibilityReport } from "@/lib/editor/seo/visibility-report";
import { useVisibilityConnector, type VisibilityConnector } from "./use-visibility-connector";
import { useVisibilityReport } from "./use-visibility-report";

export interface VisibilityRun {
  report: VisibilityReport | null;
  connector: VisibilityConnector;
}

export function useVisibilityRun(pageId: string): VisibilityRun {
  const { t } = useTranslation("editor");
  const [report, setReport] = useVisibilityReport(pageId);
  // An answer that Claude handed in through the connector (now, or while the editor was closed).
  const adoptAnswer = useCallback((answered: VisibilityReport) => {
    setReport(answered);
    toast.success(t("Claude's result has arrived."));
  }, [setReport, t]);
  const connector = useVisibilityConnector(pageId, adoptAnswer);
  return { report, connector };
}
