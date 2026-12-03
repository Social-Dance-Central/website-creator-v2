/**
 * @file use-section-detail-fields.ts
 * @description Translation-aware field derivation + writers for DetailView:
 * label/description (`handleMetaChange`), per-type content (`handleContentChange`),
 * the resolved display values, and the type-change guard (`handleTypeSelect`,
 * which routes through a confirmation when the section already has content).
 */
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { getLanguageByCode } from "@/lib/public/languages";
import type { EditorStoreApi } from "@/store";
import type { Page, Section, SectionType } from "@/types";

export function useSectionDetailFields(
  section: Section,
  page: Page,
  storeApi: EditorStoreApi,
  setPendingType: (next: SectionType | null) => void,
) {
  const {
    isDefaultLanguage,
    currentLanguage,
    getTranslatedSectionContent,
    getTranslatedSectionField,
    updateSectionTranslation,
    updateSectionField,
  } = useEditorLanguage();
  const currentLang = getLanguageByCode(currentLanguage);

  const handleMetaChange = (field: "label" | "description", value: string) => {
    if (isDefaultLanguage) {
      storeApi.getState().updateSection(section.id, { [field]: value });
      return;
    }
    // `page` is a render snapshot; `translations` is written back whole, so it
    // must be derived from the LIVE page or concurrent edits are reverted (C8).
    storeApi.getState().updatePage((live) => ({
      translations: updateSectionField(live, section.id, field, value).translations,
    }));
  };
  const handleContentChange = (updates: Record<string, unknown>) => {
    if (isDefaultLanguage) {
      storeApi.getState().updateSectionContent(section.id, updates);
      return;
    }
    storeApi.getState().updatePage((live) => {
      let newPage = live;
      for (const [field, value] of Object.entries(updates)) {
        newPage = updateSectionTranslation(newPage, section.id, field, value);
      }
      return { translations: newPage.translations };
    });
  };

  const displayLabel = getTranslatedSectionField(page, section.id, "label") ?? "";
  const displayDescription = getTranslatedSectionField(page, section.id, "description") ?? "";
  // `content` is required by the schema, but a section can still reach the
  // panel without it (legacy rows, a patch that deleted the key, a Yjs map
  // missing it). Treat that as "no content" instead of crashing on
  // `Object.keys(undefined)` (Sentry 157198889).
  const defaultContent = ((section as { content?: unknown }).content ?? {}) as Record<string, unknown>;
  // Another language: every field the default OR this language has (a field written only in
  // this language, e.g. a ticket email body left empty in the default, must still show).
  const translatedContent = isDefaultLanguage
    ? {}
    : ((page.translations?.[currentLanguage]?.sections?.[section.id]?.content ?? {}) as Record<string, unknown>);
  const content = isDefaultLanguage
    ? defaultContent
    : Object.fromEntries(
        [...new Set([...Object.keys(defaultContent), ...Object.keys(translatedContent)])].map((field) => [
          field,
          getTranslatedSectionContent(page, section.id, field),
        ]),
      );

  const handleTypeSelect = (next: SectionType) => {
    if (next === section.type) return;
    if (Object.keys(defaultContent).length > 0) setPendingType(next);
    else storeApi.getState().changeSectionType(section.id, next);
  };

  return {
    currentLang,
    isDefaultLanguage,
    handleMetaChange,
    handleContentChange,
    displayLabel,
    displayDescription,
    content,
    handleTypeSelect,
  };
}
