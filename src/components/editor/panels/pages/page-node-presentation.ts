/**
 * @file page-node-presentation.ts
 * @description Shared, hook-free presentation helpers + the page-node kind
 * metadata table used across the Pages tab's row, detail and add-dialog views.
 */
import { FileText, ChevronRight, EyeOff, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { i18nextEditor } from "@/i18n/i18n";
import { pluralize } from "@/lib/editor/format";
import { pageNodeKind, type PageNodeKind } from "@/lib/page-nodes";
import { MAX_DEPTH } from "@/lib/editor/page-tree";
import type { EditorStoreApi } from "@/store";
import type { Section } from "@/types";

// KIND_META.label values are the CANONICAL English source strings for the
// page-node kinds (rendered dynamically via i18nextEditor.t(kindLabel) at each
// call site below) — register these exact literals centrally: "Sub-page",
// "Submenu", "Hidden page", "External link".

export const KIND_META: Record<PageNodeKind, { label: string; icon: typeof FileText }> = {
  page: { label: "Sub-page", icon: FileText },
  submenu: { label: "Submenu", icon: ChevronRight },
  hidden: { label: "Hidden page", icon: EyeOff },
  external: { label: "External link", icon: ExternalLink },
};

/** One line saying what a page-node kind is: the Add page dialog and the Page type picker. */
export function pageKindDescription(kind: PageNodeKind): string {
  switch (kind) {
    case "page":
      return i18nextEditor.t("A page with its own URL, listed in the nav");
    case "submenu":
      return i18nextEditor.t("A dropdown item nested under a parent");
    case "external":
      return i18nextEditor.t("A link to another website, listed in the nav");
    case "hidden":
      return i18nextEditor.t("Reachable only by its own direct URL, not shown in the nav");
  }
}

/**
 * Tell the user which nested pages a type change moved up one level (a hidden page
 * and an external link hold none): the Page type picker and a drop on the other list.
 */
export function notifyPagesMovedUp(sections: readonly Section[], movedUpIds: readonly string[]): void {
  if (movedUpIds.length === 0) return;
  const names = sections
    .filter((s) => movedUpIds.includes(s.id))
    .map((s) => s.label || i18nextEditor.t("Untitled"));
  toast.message(i18nextEditor.t("Moved up one level: {{pages}}", { pages: names.join(", ") }), {
    description: i18nextEditor.t("Nothing can be nested under this page type. You can undo with Ctrl+Z."),
  });
}

// Per-level tile colour (L1…L5) — the "depth ramp" defined in src/chrome.css. Fills
// the 26px tile only (bg + glyph ink); the drag ghost + overlay pick up the PROJECTED
// level's colour too. Level 6+ (can't happen — capped at MAX_DEPTH) clamps to L5.
export function levelTileFor(depth: number): { bg: string; ink: string } {
  const n = Math.min(Math.max(depth, 0), MAX_DEPTH) + 1; // 1..5
  return { bg: `var(--chrome-depth-${String(n)}-bg)`, ink: `var(--chrome-depth-${String(n)}-ink)` };
}

/** Title / meta / icon for a page-node row — shared by the list row and the drag
 *  overlay clone so both render identically. */
export function pageRowPresentation(node: Section, attachedCount: number) {
  const kind = pageNodeKind(node);
  const { label: kindLabel, icon } = KIND_META[kind];
  const kindLabelT = i18nextEditor.t(kindLabel);
  const hasUrl = kind === "page" || (kind === "hidden" && node.hidden_location === "page");
  if (kind === "external") {
    // External links hold no sections and own no route — surface their destination.
    const url = (node.content as { external_url?: string }).external_url ?? "";
    const meta = url ? `${kindLabelT} · ${url}` : kindLabelT;
    return { kind, kindLabel: kindLabelT, icon, hasUrl, meta, title: node.label || kindLabelT };
  }
  // TODO(i18n): plural — pluralize() (src/lib/editor/format.ts) returns an
  // untranslated English count phrase (e.g. "3 sections"); out of scope here.
  const meta = `${kindLabelT}${hasUrl && node.page_slug ? ` · /${node.page_slug}` : ""} · ${pluralize(attachedCount, "section")}`;
  return { kind, kindLabel: kindLabelT, icon, hasUrl, meta, title: node.label || kindLabelT };
}

// Move a page node to the top/bottom of the full section array (= nav order).
export function moveTo(storeApi: EditorStoreApi, id: string, where: "top" | "bottom") {
  const ids = (storeApi.getState().page?.sections ?? []).map((s) => s.id);
  const i = ids.indexOf(id);
  if (i === -1) return;
  ids.splice(i, 1);
  if (where === "top") ids.unshift(id);
  else ids.push(id);
  storeApi.getState().reorderSections(ids);
}
