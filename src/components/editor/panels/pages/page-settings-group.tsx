/**
 * @file page-settings-group.tsx
 * @description Builds PageDetail's "Page settings" PanelGroup (publish switch, slug,
 * blog-homepage hint, parent select, hide-nav/footer toggles). Returned as a plain `<PanelGroup>`
 * element — NOT wrapped in another component — because <PanelList> shallowly
 * inspects each direct child's `props.title`/`props.summary` for its search index
 * and rendering; a wrapper component would be filtered out of both (see
 * PanelList.tsx `groups` memo).
 */
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertCircle } from "lucide-react";
import { i18nextEditor } from "@/i18n/i18n";
import { PanelGroup, PanelFieldLabel } from "@/components/editor/shared/PanelGroup";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { pageSettingsSummary } from "@/lib/editor/panel-summaries";
import { isValidCanonicalUrl } from "@/lib/public/url-utils";
import type { PageNodeKind } from "@/lib/page-nodes";
import type { Section } from "@/types";
import { NodeSlugInput } from "./NodeSlugInput";
import { PanelNote } from "@/components/editor/shared/PanelNote";

export function buildPageSettingsGroup({
  node,
  kind,
  hasUrl,
  hiddenParent,
  otherSlugs,
  parentCandidates,
  content,
  update,
  updateContent,
}: {
  node: Section;
  kind: PageNodeKind;
  hasUrl: boolean;
  /** The hidden page this one is nested under (it is left out of the site with it). */
  hiddenParent?: Section;
  otherSlugs: string[];
  parentCandidates: Section[];
  content: Record<string, unknown>;
  update: (updates: Partial<Omit<Section, "type" | "id">>) => void;
  updateContent: (patch: Record<string, unknown>) => void;
}) {
  const t = i18nextEditor.t.bind(i18nextEditor);
  return (
    <PanelGroup id="page-settings-group" key="page-settings" title={t("Page settings")} summary={pageSettingsSummary(node)}>
      {/* `show` = published. Off leaves the page, its nested pages and its sections
          out of the export (server/shared/page-visibility.ts); the editor keeps them. */}
      <ChromeSwitchRow
        label={t("Publish this page")}
        help={t("Off: the page stays here to keep working on, but it isn’t on your published site — no menu link, no address, nothing on it. Pages nested under it are left out too.")}
        checked={node.show}
        onChange={(v) => { update({ show: v }); }}
      />
      {node.show && hiddenParent && (
        <PanelNote tone="strong">
          {t("Not published: it is nested under “{{parent}}”, which is hidden.", { parent: hiddenParent.label || t("Untitled") })}
        </PanelNote>
      )}
      <div className="h-px bg-chrome-line" />

      {kind === "hidden" && (
        <PanelNote className="rounded-chrome-sm bg-chrome-surface-3 px-2.5 py-2">
          {t("A hidden page isn’t shown in the navigation — it’s only reachable by its own direct URL below.")}
        </PanelNote>
      )}

      {kind === "external" && (
        <>
          <div>
            <PanelFieldLabel>{t("Link URL")}</PanelFieldLabel>
            <Input
              value={(content.external_url as string | undefined) ?? ""}
              onChange={(e) => { updateContent({ external_url: e.target.value }); }}
              placeholder="https://example.com"
              className="h-9"
            />
            {typeof content.external_url === "string" &&
              content.external_url.trim() !== "" &&
              // Validate the NORMALISED value so a bare domain ("example.com") —
              // which the navbar accepts and auto-prefixes with https:// — is not
              // flagged as an error. Mirrors NavigationHeader's render normalisation.
              !isValidCanonicalUrl(
                content.external_url.trim().startsWith("http")
                  ? content.external_url.trim()
                  : `https://${content.external_url.trim()}`,
              ) && (
                <PanelNote tone="danger" className="mt-1 flex items-center gap-1">
                  <AlertCircle className="h-3 w-3 shrink-0" />
                  {t("Enter a valid web address, e.g. example.com or https://example.com")}
                </PanelNote>
              )}
            <PanelNote className="mt-1">
              {t("Shown in the navigation menu. Opens this address instead of a page on your site.")}
            </PanelNote>
          </div>
          <ChromeSwitchRow
            label={t("Open in a new tab")}
            help={t("Open the linked website in a separate browser tab.")}
            checked={content.external_new_tab !== false}
            onChange={(v) => { updateContent({ external_new_tab: v }); }}
          />
        </>
      )}

      {hasUrl && (
        <>
          <NodeSlugInput
            key={node.id}
            value={node.page_slug ?? ""}
            otherSlugs={otherSlugs}
            onChange={(slug) => {
              // Hidden pages always live on their own URL; keep the field consistent.
              update(
                kind === "hidden"
                  ? { page_slug: slug, hidden_location: "page" }
                  : { page_slug: slug },
              );
            }}
          />
          {node.page_slug === "blog" && (
            <PanelNote>
              {t("This is your blog homepage. Articles open at /blog/article-slug. Set its search title and description in Advanced SEO below. To customize the article list, click Preview above, then open Sections and add a Blog section; it replaces the default list. Manage articles in the Blog tab.")}
            </PanelNote>
          )}
        </>
      )}

      {(kind === "submenu" || kind === "page" || kind === "external") && (
        <div>
          <PanelFieldLabel>{kind === "submenu" ? t("Parent") : t("Nest under (optional)")}</PanelFieldLabel>
          <Select
            value={node.parent_section_id ?? "__none__"}
            onValueChange={(value) => {
              update({ parent_section_id: value && value !== "__none__" ? value : undefined });
            }}
          >
            <SelectTrigger className="h-9">
              <SelectValue>
                {(value) => {
                  const parent = parentCandidates.find((s) => s.id === value);
                  return parent ? parent.label : t("Top level (none)");
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">
                <span className="text-chrome-ink-3">{t("Top level (none)")}</span>
              </SelectItem>
              {parentCandidates.map((s) => (
                <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Campaign landings: hide the shared nav/footer on this page only. */}
      {hasUrl && (
        <>
          <div className="h-px bg-chrome-line" />
          <ChromeSwitchRow
            label={t("Hide navigation header")}
            help={t("Remove the top navigation bar on this page.")}
            checked={content.hide_nav === true}
            onChange={(v) => { updateContent({ hide_nav: v }); }}
          />
          <ChromeSwitchRow
            label={t("Hide footer")}
            help={t("Remove the site footer on this page.")}
            checked={content.hide_footer === true}
            onChange={(v) => { updateContent({ hide_footer: v }); }}
          />
        </>
      )}
    </PanelGroup>
  );
}
