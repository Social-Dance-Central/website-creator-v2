/**
 * @file page-settings-group.tsx
 * @description Builds PageDetail's "Page settings" PanelGroup (slug, blog-homepage
 * hint, parent select, hide-nav/footer toggles). Returned as a plain `<PanelGroup>`
 * element — NOT wrapped in another component — because <PanelList> shallowly
 * inspects each direct child's `props.title`/`props.summary` for its search index
 * and rendering; a wrapper component would be filtered out of both (see
 * PanelList.tsx `groups` memo).
 */
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PanelGroup, PanelFieldLabel } from "@/components/editor/shared/PanelGroup";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { pageSettingsSummary } from "@/lib/editor/panel-summaries";
import type { PageNodeKind } from "@/lib/page-nodes";
import type { Section } from "@/types";
import { NodeSlugInput } from "./NodeSlugInput";

export function buildPageSettingsGroup({
  node,
  kind,
  hasUrl,
  otherSlugs,
  parentCandidates,
  content,
  update,
  updateContent,
}: {
  node: Section;
  kind: PageNodeKind;
  hasUrl: boolean;
  otherSlugs: string[];
  parentCandidates: Section[];
  content: Record<string, unknown>;
  update: (updates: Partial<Omit<Section, "type" | "id">>) => void;
  updateContent: (patch: Record<string, unknown>) => void;
}) {
  return (
    <PanelGroup key="page-settings" title="Page settings" summary={pageSettingsSummary(node)}>
      {kind === "hidden" && (
        <p className="rounded-chrome-sm bg-chrome-surface-3 px-2.5 py-2 text-[11px] text-chrome-ink-3">
          A hidden page isn’t shown in the navigation — it’s only reachable by its
          own direct URL below.
        </p>
      )}

      {hasUrl && (
        <>
          <NodeSlugInput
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
            <p className="text-[11.5px] text-chrome-ink-3">
              This is your blog homepage. Articles open at /blog/article-slug.
              Set its search title and description in Advanced SEO below. To customize
              the article list, click Preview above, then open Sections and add a Blog section;
              it replaces the default list. Manage articles in the Blog tab.
            </p>
          )}
        </>
      )}

      {(kind === "submenu" || kind === "page") && (
        <div>
          <PanelFieldLabel>{kind === "page" ? "Nest under (optional)" : "Parent"}</PanelFieldLabel>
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
                  return parent ? parent.label : "Top level (none)";
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">
                <span className="text-chrome-ink-3">Top level (none)</span>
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
            label="Hide navigation header"
            help="Remove the top navigation bar on this page."
            checked={content.hide_nav === true}
            onChange={(v) => { updateContent({ hide_nav: v }); }}
          />
          <ChromeSwitchRow
            label="Hide footer"
            help="Remove the site footer on this page."
            checked={content.hide_footer === true}
            onChange={(v) => { updateContent({ hide_footer: v }); }}
          />
        </>
      )}
    </PanelGroup>
  );
}
