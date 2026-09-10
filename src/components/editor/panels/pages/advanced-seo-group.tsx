/**
 * @file advanced-seo-group.tsx
 * @description Builds PageDetail's "Advanced SEO" PanelGroup (per-page title,
 * meta description, noindex, canonical URL). Returned as a plain `<PanelGroup>`
 * element for the same reason as `page-settings-group.tsx` (see its header comment).
 * Only rendered by the caller when `hasUrl` is true.
 */
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AlertCircle } from "lucide-react";
import { PanelGroup, PanelFieldLabel } from "@/components/editor/shared/PanelGroup";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { advancedSeoSummary } from "@/lib/editor/panel-summaries";
import { isValidCanonicalUrl } from "@/lib/public/url-utils";

export function buildAdvancedSeoGroup({
  advancedSeoEnabled,
  updateContent,
  seoTitle,
  setSeo,
  seoDescription,
  content,
  nodeLabel,
}: {
  advancedSeoEnabled: boolean;
  updateContent: (patch: Record<string, unknown>) => void;
  seoTitle: string;
  setSeo: (field: "seo_title" | "seo_description", value: string) => void;
  seoDescription: string;
  content: Record<string, unknown>;
  nodeLabel: string;
}) {
  return (
    <PanelGroup
      key="advanced-seo"
      title="Advanced SEO"
      summary={advancedSeoSummary(advancedSeoEnabled)}
      toggle={{
        checked: advancedSeoEnabled,
        onChange: (v) => { updateContent({ advanced_seo: v }); },
        label: "Enable advanced SEO",
      }}
    >
      <div>
        <PanelFieldLabel>Page title</PanelFieldLabel>
        <Input
          value={seoTitle}
          onChange={(e) => { setSeo("seo_title", e.target.value); }}
          placeholder={nodeLabel || "This page's title"}
          maxLength={60}
          className="h-9"
        />
        <p className="mt-1 text-[11px] text-chrome-ink-3">
          {seoTitle.length}/60 chars • Recommended: 50–60
        </p>
      </div>
      <div>
        <PanelFieldLabel>Meta description</PanelFieldLabel>
        <Textarea
          value={seoDescription}
          onChange={(e) => { setSeo("seo_description", e.target.value); }}
          placeholder="Describe this page in 1–2 sentences"
          maxLength={160}
          rows={3}
        />
        <p className="mt-1 text-[11px] text-chrome-ink-3">
          {seoDescription.length}/160 chars • Recommended: 150–160
        </p>
      </div>
      <ChromeSwitchRow
        label="Hide from search engines"
        help="Add a noindex tag and drop this page from the sitemap."
        checked={content.noindex === true}
        onChange={(v) => { updateContent({ noindex: v }); }}
      />
      <div>
        <PanelFieldLabel>Canonical URL</PanelFieldLabel>
        <Input
          value={(content.canonical_url as string | undefined) ?? ""}
          onChange={(e) => { updateContent({ canonical_url: e.target.value }); }}
          placeholder="https://example.com/this-page"
          className="h-9"
        />
        <p className="mt-1 text-[11px] text-chrome-ink-3">
          Overrides the site-wide canonical for this page only. Enter the full
          absolute URL (it may point to another domain). Leave blank to use your
          site's default.
        </p>
        {typeof content.canonical_url === "string" &&
          content.canonical_url.trim() !== "" &&
          !isValidCanonicalUrl(content.canonical_url) && (
            <p className="mt-1 flex items-center gap-1 text-[11px] text-chrome-danger">
              <AlertCircle className="h-3 w-3 shrink-0" />
              Enter a full URL starting with http:// or https://
            </p>
          )}
      </div>
    </PanelGroup>
  );
}
