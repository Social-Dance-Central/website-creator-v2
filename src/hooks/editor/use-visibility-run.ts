/**
 * @file use-visibility-run.ts
 * @description `useVisibilityRun`: everything the Search & AI visibility panel knows about the
 * page's last result and the run in progress, in one place, because two parts of the panel share
 * it: the one-button flow on top (`ImproveSeoPanel`) and the step-by-step check under "More
 * options" (`VisibilityCheckPanel`). It holds the stored answer, takes over a new one from the
 * Claude connector (with a toast), and says whether this editor serves the connector at all.
 */
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { isConnectorAvailable } from "@/lib/editor/seo/visibility-connector";
import type { VisibilityReport } from "@/lib/editor/seo/visibility-report";
import { useVisibilityConnector, type VisibilityConnector } from "./use-visibility-connector";
import { useVisibilityReport, type SetVisibilityReport } from "./use-visibility-report";

export interface VisibilityRun {
  report: VisibilityReport | null;
  setReport: SetVisibilityReport;
  connector: VisibilityConnector;
  /** Whether this editor serves the Claude connector; null until its server has answered. */
  connectorOn: boolean | null;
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
  const [connectorOn, setConnectorOn] = useState<boolean | null>(null);
  useEffect(() => {
    let current = true;
    void isConnectorAvailable().then((available) => { if (current) setConnectorOn(available); });
    return () => { current = false; };
  }, []);
  return { report, setReport, connector, connectorOn };
}
