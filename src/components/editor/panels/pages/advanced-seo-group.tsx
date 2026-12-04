/**
 * @file advanced-seo-group.tsx
 * @description Builds PageDetail's "Advanced SEO" PanelGroup (per-page title,
 * meta description, share image, noindex, canonical URL). Returned as a plain `<PanelGroup>`
 * element for the same reason as `page-settings-group.tsx` (see its header comment).
 * Only rendered by the caller when `hasUrl` is true.
 */
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AlertCircle } from "lucide-react";
import { i18nextEditor } from "@/i18n/i18n";
import { PanelGroup, PanelFieldLabel } from "@/components/editor/shared/PanelGroup";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { advancedSeoSummary } from "@/lib/editor/panel-summaries";
import { isValidCanonicalUrl } from "@/lib/public/url-utils";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";

export function buildAdvancedSeoGroup({
  advancedSeoEnabled,
  updateContent,
  seoTitle,
  setSeo,
  seoDescription,
  content,
  nodeLabel,
  pageId,
}: {
  advancedSeoEnabled: boolean;
  updateContent: (patch: Record<string, unknown>) => void;
  seoTitle: string;
  setSeo: (field: "seo_title" | "seo_description", value: string) => void;
  seoDescription: string;
  content: Record<string, unknown>;
  nodeLabel: string;
  /** Owning page id, so the share-image upload lands in this page's media. */
  pageId?: string;
}) {
  const t = i18nextEditor.t.bind(i18nextEditor);
  return (
    <PanelGroup id="advanced-seo-group"
      key="advanced-seo"
      title={t("Advanced SEO")}
      summary={advancedSeoSummary(advancedSeoEnabled)}
      toggle={{
        checked: advancedSeoEnabled,
        onChange: (v) => { updateContent({ advanced_seo: v }); },
        label: t("Enable advanced SEO"),
      }}
    >
      <div>
        <PanelFieldLabel>{t("Page title")}</PanelFieldLabel>
        <Input
          value={seoTitle}
          onChange={(e) => { setSeo("seo_title", e.target.value); }}
          placeholder={nodeLabel || t("This page's title")}
          maxLength={60}
          className="h-9"
        />
        <PanelNote className="mt-1">
          {t("{{count}}/60 chars • Recommended: 50–60", { count: seoTitle.length })}
        </PanelNote>
      </div>
      <div>
        <PanelFieldLabel>{t("Meta description")}</PanelFieldLabel>
        <Textarea
          value={seoDescription}
          onChange={(e) => { setSeo("seo_description", e.target.value); }}
          placeholder={t("Describe this page in 1–2 sentences")}
          maxLength={160}
          rows={3}
        />
        <PanelNote className="mt-1">
          {t("{{count}}/160 chars • Recommended: 150–160", { count: seoDescription.length })}
        </PanelNote>
      </div>
      <div>
        <ImageUpload
          label={t("Share image")}
          value={typeof content.seo_image === "string" ? content.seo_image : ""}
          onChange={(url) => { updateContent({ seo_image: url }); }}
          pageId={pageId}
        />
        <PanelNote className="mt-1">
          {t("Shown when this page's link is shared (WhatsApp, Instagram, Facebook…). Leave empty to use the site's image from SEO settings.")}
        </PanelNote>
      </div>
      <ChromeSwitchRow
        label={t("Hide from search engines")}
        help={t("Add a noindex tag and drop this page from the sitemap.")}
        checked={content.noindex === true}
        onChange={(v) => { updateContent({ noindex: v }); }}
      />
      <div>
        <PanelFieldLabel>{t("Canonical URL")}</PanelFieldLabel>
        <Input
          value={(content.canonical_url as string | undefined) ?? ""}
          onChange={(e) => { updateContent({ canonical_url: e.target.value }); }}
          placeholder="https://example.com/this-page"
          className="h-9"
        />
        <PanelNote className="mt-1">
          {t("Overrides the site-wide canonical for this page only. Enter the full absolute URL (it may point to another domain). Leave blank to use your site's default.")}
        </PanelNote>
        {typeof content.canonical_url === "string" &&
          content.canonical_url.trim() !== "" &&
          !isValidCanonicalUrl(content.canonical_url) && (
            <PanelNote tone="danger" className="mt-1 flex items-center gap-1">
              <AlertCircle className="h-3 w-3 shrink-0" />
              {t("Enter a full URL starting with http:// or https://")}
            </PanelNote>
          )}
      </div>
    </PanelGroup>
  );
}
