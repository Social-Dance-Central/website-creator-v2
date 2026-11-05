/**
 * @file page-title-group.tsx
 * @description PageDetail's "Page title" PanelGroup (any site with a URL). Shows the
 * page name as a visible title (AppPageTitle) with an optional subtitle; both live
 * in the page node's content bag (`show_page_title`, `page_subtitle`; the subtitle
 * is translatable, so PageDetail hands in the current language's value). On by
 * default in app mode, opt-in for websites (showsPageTitle). Also holds the
 * site-wide title glow (`app_title_glow`), since it only styles these titles.
 * Returned as a plain `<PanelGroup>` element (PanelList needs direct children).
 */
import { Heading } from "lucide-react";
import { Input } from "@/components/ui/input";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { i18nextEditor } from "@/i18n/i18n";
import { resolveAppConfig, showsPageTitle } from "@/lib/public/app-config";
import type { Page } from "@/types";

interface PageTitleGroupArgs {
  page: Page;
  content: Record<string, unknown>;
  updateContent: (patch: Record<string, unknown>) => void;
  /** The subtitle in the language being edited (falls back to the default language). */
  subtitle: string;
  /** Translation-aware writer: default language edits content, others store a translation. */
  onSubtitleChange: (value: string) => void;
  updatePage: (updates: Partial<Page>) => void;
}

export function buildPageTitleGroup({ page, content, updateContent, subtitle, onSubtitleChange, updatePage }: PageTitleGroupArgs) {
  const t = (key: string) => i18nextEditor.t(key);
  const app = resolveAppConfig(page);
  const shown = showsPageTitle(app, content);
  return (
    <PanelGroup id="page-title-group"
      key="page-title"
      title={t("Page title")}
      summary={shown ? (subtitle ? t("Title + subtitle") : t("Title")) : t("Hidden")}
      icon={Heading}
      toggle={{
        checked: shown,
        onChange: (v) => { updateContent({ show_page_title: v }); },
        label: t("Show page title"),
      }}
    >
      <FieldRow label={t("Subtitle (optional)")} htmlFor="page_subtitle" help={t("Shown under the page title.")}>
        <Input
          id="page_subtitle"
          value={subtitle}
          onChange={(e) => { onSubtitleChange(e.target.value); }}
        />
      </FieldRow>
      <ChromeSwitchRow
        label={t("Title glow")}
        help={t("Adds a neon glow to every page title, tinted with your glow colour.")}
        checked={app.titleGlow}
        onChange={(v) => { updatePage({ app_title_glow: v }); }}
      />
    </PanelGroup>
  );
}
