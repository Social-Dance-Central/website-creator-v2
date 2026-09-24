/**
 * @file use-line-background.ts
 * @description Card-vs-line background wiring for DetailView: "Card background"
 * applies to layouts that have a card box; "Background" (line) is shared across
 * a card-grid row and reads/writes the row's FIRST card, while divider fields
 * stay on the current section (the row divider is driven by the row's last card
 * at render).
 */
import { useTranslation } from "react-i18next";
import { isCardGridLayout, getLineSectionIds } from "@/lib/section-layout-matrix";
import type { EditorStoreApi } from "@/store";
import type { Page, Section } from "@/types";

const DIVIDER_KEYS = new Set(["divider_type", "divider_color", "divider_intensity"]);

export function useLineBackground(section: Section, page: Page, storeApi: EditorStoreApi) {
  const { t } = useTranslation("editor");
  const layoutHasCard = section.layout === "card" || isCardGridLayout(section.layout);
  const isGridLine = isCardGridLayout(section.layout);
  const lineSectionIds = isGridLine
    ? getLineSectionIds(page.sections ?? [], section.id)
    : [section.id];
  const lineFirstId = lineSectionIds[0] ?? section.id;
  const lineFirst =
    (page.sections ?? []).find((s) => s.id === lineFirstId) ?? section;

  // Line background writes target the row's first card; divider fields stay on the
  // current section (the row divider is driven by the row's last card at render).
  const onLineBackgroundChange = (updates: Record<string, unknown>) => {
    const own: Record<string, unknown> = {};
    const line: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(updates)) {
      if (DIVIDER_KEYS.has(k)) own[k] = v;
      else line[k] = v;
    }
    if (Object.keys(own).length > 0) storeApi.getState().updateSection(section.id, own);
    if (Object.keys(line).length > 0) {
      storeApi.getState().updateSection(lineFirstId, line);
    }
  };

  const lineBgSummary =
    lineFirst.background_type && lineFirst.background_type !== "default"
      // i18n: capitalized background_type is a runtime enum value (solid/gradient/image/
      // video…), not a static label from a discoverable constant — skipped, see report.
      ? lineFirst.background_type.charAt(0).toUpperCase() + lineFirst.background_type.slice(1)
      : t("Theme default");

  return { layoutHasCard, isGridLine, lineFirst, onLineBackgroundChange, lineBgSummary };
}
