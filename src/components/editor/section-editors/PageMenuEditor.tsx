/**
 * @file PageMenuEditor.tsx
 * @description Sections-tab body for a Page menu section: which pages it lists
 * (this page's sub-pages, the site's top-level pages, or a chosen page's
 * sub-pages) and the button look. The pages themselves — order, nesting, URLs —
 * are edited in the Pages tab.
 */
import { useTranslation } from "react-i18next";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { PAGE_MENU_TOP } from "@/components/public/navigation/build-nav-items";
import { toPlainText } from "@/lib/public/rich-text";
import type { AppMenuStyle } from "@/lib/public/app-config";
import type { EditorProps } from "./section-editor-props";

/** Select can't hold "" — the "this page" choice maps to the stored empty source. */
const CURRENT_PAGE = "__current__";

export default function PageMenuEditor({ content, onContentChange, sections = [] }: EditorProps<"page_menu">) {
  const { t } = useTranslation("editor");
  const source = typeof content.source === "string" && content.source ? content.source : CURRENT_PAGE;
  const style = content.menu_style === "glass" || content.menu_style === "outline" ? content.menu_style : "theme";
  // Any page with its own URL can be a menu's parent.
  const pages = sections.filter((s) => s.show !== false && s.navigation_mode === "page" && s.page_slug);

  return (
    <div className="space-y-3">
      <FieldRow
        label={t("Show buttons for")}
        htmlFor="page_menu_source"
        help={t("Add, order and nest pages in the Pages tab. Only pages with a URL get a button.")}
      >
        <Select
          value={source}
          onValueChange={(v) => { onContentChange({ source: !v || v === CURRENT_PAGE ? "" : v }); }}
        >
          <SelectTrigger id="page_menu_source">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={CURRENT_PAGE}>{t("This page's sub-pages")}</SelectItem>
            <SelectItem value={PAGE_MENU_TOP}>{t("Top-level pages")}</SelectItem>
            {pages.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {t("Sub-pages of {{page}}", { page: toPlainText(p.label) || p.page_slug })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FieldRow>

      <FieldRow label={t("Button style")} help={t("Theme uses your button style; Glass and Outline use the heading font in capitals.")}>
        <ChromeSegmented<AppMenuStyle>
          ariaLabel={t("Button style")}
          value={style}
          onChange={(v) => { onContentChange({ menu_style: v }); }}
          options={[
            { value: "theme", label: t("Theme") },
            { value: "glass", label: t("Glass") },
            { value: "outline", label: t("Outline") },
          ]}
        />
      </FieldRow>
    </div>
  );
}
