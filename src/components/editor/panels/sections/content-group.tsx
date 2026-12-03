/**
 * @file content-group.tsx
 * @description Builds DetailView's "Content" PanelGroup (the language chip + the
 * per-type SectionEditorRegistry body). Returned as a plain `<PanelGroup>`
 * element — NOT wrapped in another component — because <PanelList> shallowly
 * inspects each direct child's `props.title`/`props.summary` for its search index
 * and rendering; a wrapper component would be filtered out of both (see
 * PanelList.tsx `groups` memo). Only rendered by the caller when `!isEmpty`.
 */
import { cn } from "@/lib/utils";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { SectionEditorRegistry } from "@/components/editor/section-editors/SectionEditorRegistry";
import { LanguageFlag } from "@/lib/public/LanguageFlag";
import { sectionContentSummary } from "@/lib/editor/panel-summaries";
import { scheduleFromSections } from "@/lib/public/schedule";
import { resolveAppConfig } from "@/lib/public/app-config";
import { backendIdsInUse } from "@/lib/editor/section-backend-ids";
import { i18nextEditor } from "@/i18n/i18n";
import type { Language } from "@/lib/public/languages";
import type { Page, Section } from "@/types";
import type { TicketEmailPageFields } from "@/components/editor/section-editors/section-editor-props";

/**
 * The page fields the ticket email uses (strings only; what the email preview sends), in the
 * editor's current language: its code, and the page's translated title and place in it.
 */
function ticketEmailPageFields(page: Page, language: string | undefined, isDefaultLanguage: boolean): TicketEmailPageFields {
  const rec = page as unknown as Record<string, unknown>;
  const translated = !isDefaultLanguage && language
    ? ((page.translations as Record<string, Record<string, unknown>> | undefined)?.[language] ?? {})
    : {};
  const out: Record<string, string> = {};
  for (const key of ["title", "color_primary", "color_background", "logo", "seo_image", "start_date", "end_date", "location_text", "font_heading"] as const) {
    const own = key === "title" || key === "location_text" ? translated[key] : undefined;
    const value = typeof own === "string" && own ? own : rec[key];
    if (typeof value === "string" && value) out[key] = value;
  }
  const code = isDefaultLanguage ? (page.default_language || "en") : language;
  if (code) out.language = code;
  return out;
}

export function buildContentGroup({
  section,
  page,
  pageId,
  currentLang,
  isDefaultLanguage,
  content,
  onContentChange,
}: {
  section: Section;
  page: Page;
  pageId: string;
  currentLang: Language | undefined;
  isDefaultLanguage: boolean;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}) {
  return (
    <PanelGroup id="content-group" key="content" title={i18nextEditor.t("Content")} summary={sectionContentSummary(section)}>
      <div
        className={cn(
          "flex items-center gap-2 rounded-chrome-sm px-2.5 py-1.5 text-[11.5px] font-semibold",
          isDefaultLanguage
            ? "bg-chrome-surface-3 text-chrome-ink-2"
            : "bg-chrome-accent-bg text-chrome-accent-ink",
        )}
      >
        <LanguageFlag language={currentLang} />
        <span>{i18nextEditor.t("Editing in {{name}}", { name: currentLang?.nativeName })}</span>
      </div>
      <SectionEditorRegistry
        sectionType={section.type}
        sectionId={section.id}
        pageId={pageId}
        content={content}
        onContentChange={onContentChange}
        sections={page.sections?.map((s) => ({
          id: s.id,
          label: s.label,
          navigation_mode: s.navigation_mode,
          page_slug: s.page_slug,
          hidden_location: s.hidden_location,
          show: s.show,
        }))}
        schedule={section.type === "session_list" ? scheduleFromSections(page.sections, { ...resolveAppConfig(page), language: page.default_language }) : undefined}
        emailPage={section.type === "ticket_store" ? ticketEmailPageFields(page, currentLang?.code, isDefaultLanguage) : undefined}
        backendIdsInUse={section.type === "poll" || section.type === "survey" ? backendIdsInUse(page.sections, section.type, section.id) : undefined}
      />
    </PanelGroup>
  );
}
