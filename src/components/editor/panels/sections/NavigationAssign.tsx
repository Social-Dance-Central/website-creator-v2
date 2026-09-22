/**
 * @file NavigationAssign.tsx
 * @description Radio list that assigns a content section to a page (Main, or a
 * page node with a URL) — the body of DetailView's "Navigation" group — plus the
 * `navSummary` helper that produces that group's collapsed summary text.
 */
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { i18nextEditor } from "@/i18n/i18n";
import {
  isPageNodeSection,
  pageNodeKind,
  getSectionAssignment,
  MAIN_PAGE_ID,
} from "@/lib/page-nodes";
import type { EditorStoreApi } from "@/store";
import type { Page, Section } from "@/types";

// A short human-readable summary of the section's page placement.
export function navSummary(section: Section, page: Page): string {
  const { target } = getSectionAssignment(section);
  if (target === MAIN_PAGE_ID) {
    return (section.navigation_mode ?? "menu") === "hidden"
      ? i18nextEditor.t("On main page (no nav link)")
      : i18nextEditor.t("In main menu");
  }
  const node = (page.sections ?? []).find((s) => s.id === target);
  return node
    ? i18nextEditor.t("On {{name}}", { name: node.label })
    : i18nextEditor.t("On a sub-page");
}

export function NavigationAssign({
  section,
  page,
  storeApi,
}: {
  section: Section;
  page: Page;
  storeApi: EditorStoreApi;
}) {
  const { t } = useTranslation("editor");
  const { target, inNav } = getSectionAssignment(section);
  // A content section can be placed on Main, any sub-page (needs a URL), or any
  // hidden page. Submenus don't render content of their own, so they're excluded.
  const pageTargets = (page.sections ?? []).filter((s) => {
    if (!isPageNodeSection(s)) return false;
    const kind = pageNodeKind(s);
    // Submenus and external links hold no page content of their own.
    if (kind === "submenu" || kind === "external") return false;
    if (kind === "hidden") return true;
    return !!s.page_slug;
  });

  const options: { key: string; label: string; desc: string; active: boolean; apply: () => void }[] = [
    {
      key: "main-nav",
      label: t("Main menu"),
      desc: t("Shown on the main page and linked in the navigation"),
      active: target === MAIN_PAGE_ID && inNav,
      apply: () => { storeApi.getState().assignSectionToPage(section.id, MAIN_PAGE_ID, true); },
    },
    {
      key: "main-hidden",
      label: t("Main page, no nav link"),
      desc: t("On the main page but not shown in the navigation menu"),
      active: target === MAIN_PAGE_ID && !inNav,
      apply: () => { storeApi.getState().assignSectionToPage(section.id, MAIN_PAGE_ID, false); },
    },
    ...pageTargets.map((node) => ({
      key: node.id,
      label: t("On {{name}}", { name: node.label }),
      desc: node.page_slug
        ? t("Renders on the /{{slug}} page", { slug: node.page_slug })
        : t("On a hidden page (give it a URL to publish)"),
      active: target === node.id,
      apply: () => { storeApi.getState().assignSectionToPage(section.id, node.id); },
    })),
  ];

  return (
    <div className="flex flex-col gap-1.5">
      {options.map((o) => (
        <button
          key={o.key}
          onClick={o.apply}
          className={cn(
            "flex items-start gap-2 rounded-chrome-sm border px-2.5 py-2 text-left transition-colors",
            o.active
              ? "border-chrome-accent bg-chrome-accent-bg"
              : "border-chrome-line hover:border-chrome-accent/50",
          )}
        >
          <span
            className={cn(
              "mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border-2",
              o.active ? "border-chrome-accent" : "border-chrome-ink-3/40",
            )}
          >
            {o.active && <span className="h-1.5 w-1.5 rounded-full bg-chrome-accent" />}
          </span>
          <span className="min-w-0">
            <span className="block text-[12px] font-semibold text-chrome-ink">{o.label}</span>
            <span className="block text-[10.5px] text-chrome-ink-3">{o.desc}</span>
          </span>
        </button>
      ))}
      <p className="mt-1 text-[10.5px] text-chrome-ink-3">
        {t("Create and organise pages, sub-pages and hidden pages in the Pages tab.")}
      </p>
    </div>
  );
}
