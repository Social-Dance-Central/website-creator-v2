/**
 * @file use-visibility-report.ts
 * @description `useVisibilityReport`: the last Search & AI visibility answer read for a page, kept
 * in this browser (`visibility-storage.ts`). It is used by the group's body
 * (`VisibilityCheckPanel`, a lazy chunk), so the answer's schema is not part of the editor's
 * startup code: the group's summary line needs only the date and reads it through
 * `visibility-summary.ts`. The state follows the page id, so switching pages never shows another
 * site's answer. Editor-only.
 */
import { useCallback, useMemo, useState } from "react";
import type { VisibilityReport } from "@/lib/editor/seo/visibility-report";
import { loadStoredReport, storeReport } from "@/lib/editor/seo/visibility-storage";

export type SetVisibilityReport = (report: VisibilityReport | null) => void;

export function useVisibilityReport(pageId: string): [VisibilityReport | null, SetVisibilityReport] {
  const stored = useMemo(() => loadStoredReport(pageId), [pageId]);
  const [changed, setChanged] = useState<{ pageId: string; report: VisibilityReport | null } | null>(null);
  const setReport = useCallback<SetVisibilityReport>(
    (report) => {
      storeReport(pageId, report);
      setChanged({ pageId, report });
    },
    [pageId],
  );
  return [changed?.pageId === pageId ? changed.report : stored, setReport];
}
