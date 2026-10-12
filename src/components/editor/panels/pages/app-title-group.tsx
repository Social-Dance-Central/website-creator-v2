/**
 * @file app-title-group.tsx
 * @description PageDetail's "Page title" PanelGroup — app mode only. App sub-pages
 * show the page name as a visible title (AppPageTitle) with an optional subtitle;
 * both live in the page node's content bag (`show_page_title`, `page_subtitle`).
 * Returned as a plain `<PanelGroup>` element (PanelList needs direct children).
 */
import { Heading } from "lucide-react";
import { Input } from "@/components/ui/input";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { i18nextEditor } from "@/i18n/i18n";

interface AppTitleGroupArgs {
  content: Record<string, unknown>;
  updateContent: (patch: Record<string, unknown>) => void;
}

export function buildAppTitleGroup({ content, updateContent }: AppTitleGroupArgs) {
  const t = (key: string) => i18nextEditor.t(key);
  const shown = content.show_page_title !== false;
  const subtitle = typeof content.page_subtitle === "string" ? content.page_subtitle : "";
  return (
    <PanelGroup
      key="app-page-title"
      title={t("Page title")}
      summary={shown ? (subtitle ? t("Title + subtitle") : t("Title")) : t("Hidden")}
      icon={Heading}
      toggle={{
        checked: shown,
        onChange: (v) => { updateContent({ show_page_title: v }); },
        label: t("Show page title"),
      }}
    >
      <FieldRow label={t("Subtitle (optional)")} htmlFor="app_page_subtitle" help={t("Shown under the page title in the app.")}>
        <Input
          id="app_page_subtitle"
          value={subtitle}
          onChange={(e) => { updateContent({ page_subtitle: e.target.value }); }}
        />
      </FieldRow>
    </PanelGroup>
  );
}
