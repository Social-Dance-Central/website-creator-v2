import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";

interface BlogSectionEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function BlogSectionEditor({ content, onContentChange }: BlogSectionEditorProps) {
  const { t } = useTranslation("editor");
  const blogLayout = typeof content.blogLayout === "string" ? content.blogLayout : "grid";
  const title = typeof content.title === "string" ? content.title : "";
  const postCount = typeof content.postCount === "number" ? content.postCount : 6;
  const showViewAll = typeof content.showViewAll === "boolean" ? content.showViewAll : true;

  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-chrome-surface-2 border border-chrome-line p-4 text-sm text-chrome-ink-3">
        {t("Blog posts are managed in the")} <strong className="text-chrome-ink">{t("Blog tab")}</strong>. {t("Use this section to configure how posts are displayed on the page.")}
      </div>

      <FieldRow label={t("Section title")}>
        <Input
          value={title}
          onChange={(e) => { onContentChange({ title: e.target.value }); }}
          placeholder={t("e.g. Latest News")}
        />
      </FieldRow>

      <FieldRow label={t("Display mode")}>
        <Select
          value={blogLayout}
          onValueChange={(v) => {
            onContentChange({ blogLayout: v });
          }}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="grid">{t("Grid (3 columns)")}</SelectItem>
            <SelectItem value="list">{t("List (full width)")}</SelectItem>
            <SelectItem value="featured">{t("Featured (1 large + 2 small)")}</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      <FieldRow label={t("Number of posts to show")}>
        <Input
          type="number"
          min={1}
          max={50}
          value={String(postCount)}
          onChange={(e) => {
            const n = parseInt(e.target.value, 10);
            if (!isNaN(n) && n >= 1) {
              onContentChange({ postCount: n });
            }
          }}
        />
      </FieldRow>

      <ChromeSwitchRow
        label={t('Show "View All" link')}
        checked={showViewAll}
        onChange={(checked) => { onContentChange({ showViewAll: checked }); }}
      />
    </div>
  );
}
