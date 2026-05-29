import React, { createContext, useContext, useState, useCallback, useMemo } from "react";
import type { Page, Translation } from "@/types";

type TranslationKey = keyof Translation;
type TranslatablePageField = Exclude<TranslationKey, "sections">;

/** Page-level fields that carry per-language translations (mirrors translationSchema). */
const TRANSLATABLE_PAGE_FIELDS: TranslatablePageField[] = [
  "title",
  "tagline",
  "location_text",
  "main_cta_label",
  "main_cta_target",
  "bottom_cta_label",
  "bottom_cta_target",
  "bottom_cta_heading",
  "bottom_cta_description",
  "floating_cta_label",
  "floating_cta_target",
  "business_name",
  "business_tagline",
  "business_description",
  "seo_title",
  "seo_description",
];

interface EditorLanguageContextType {
  currentLanguage: string;
  isDefaultLanguage: boolean;
  setLanguage: (lang: string) => void;
  getTranslatedValue: (page: Page, field: TranslationKey) => unknown;
  getTranslatedSectionContent: (page: Page, sectionId: string, field: string) => unknown;
  updateTranslation: (page: Page, field: TranslationKey, value: unknown) => Page;
  updateSectionTranslation: (page: Page, sectionId: string, field: string, value: unknown) => Page;
  /**
   * Seed the current (non-default) language with every translatable page field and
   * each section's label/description/content copied from the default language.
   * Returns a new Page; callers persist `{ translations }`. No-op on default language.
   */
  copyFromDefault: (page: Page) => Page;
}

const EditorLanguageContext = createContext<EditorLanguageContextType | null>(null);

interface EditorLanguageProviderProps {
  children: React.ReactNode;
  defaultLanguage?: string;
}

export function EditorLanguageProvider({
  children,
  defaultLanguage = "en",
}: EditorLanguageProviderProps): React.ReactElement {
  const [currentLanguage, setCurrentLanguage] = useState(defaultLanguage);

  const isDefaultLanguage = useMemo(
    () => currentLanguage === defaultLanguage,
    [currentLanguage, defaultLanguage],
  );

  const setLanguage = useCallback((lang: string) => {
    setCurrentLanguage(lang);
  }, []);

  const getTranslatedValue = useCallback(
    (page: Page, field: TranslationKey): unknown => {
      if (isDefaultLanguage) {
        return (page as Record<string, unknown>)[field as string];
      }
      const translation = page.translations?.[currentLanguage];
      if (translation && (translation as Record<string, unknown>)[field as string] !== undefined) {
        return (translation as Record<string, unknown>)[field as string];
      }
      // Fallback to default language
      return (page as Record<string, unknown>)[field as string];
    },
    [currentLanguage, isDefaultLanguage],
  );

  const getTranslatedSectionContent = useCallback(
    (page: Page, sectionId: string, field: string): unknown => {
      const section = page.sections?.find((s) => s.id === sectionId);
      if (!section) return undefined;

      if (isDefaultLanguage) {
        return (section.content as Record<string, unknown>)[field];
      }

      const sectionTranslation = page.translations?.[currentLanguage]?.sections?.[sectionId];
      if (sectionTranslation?.content?.[field] !== undefined) {
        return sectionTranslation.content[field];
      }
      // Fallback to default
      return (section.content as Record<string, unknown>)[field];
    },
    [currentLanguage, isDefaultLanguage],
  );

  const updateTranslation = useCallback(
    (page: Page, field: TranslationKey, value: unknown): Page => {
      if (isDefaultLanguage) {
        return { ...page, [field]: value };
      }

      const translations = { ...(page.translations ?? {}) };
      translations[currentLanguage] = {
        ...(translations[currentLanguage] ?? {}),
        [field]: value,
      };

      return { ...page, translations };
    },
    [currentLanguage, isDefaultLanguage],
  );

  const updateSectionTranslation = useCallback(
    (page: Page, sectionId: string, field: string, value: unknown): Page => {
      if (isDefaultLanguage) {
        const sections = page.sections?.map((s) =>
          s.id === sectionId
            ? { ...s, content: { ...s.content, [field]: value } }
            : s,
        );
        return { ...page, sections };
      }

      const translations = { ...(page.translations ?? {}) };
      const langTranslation = { ...(translations[currentLanguage] ?? {}) };
      const sectionsTranslation = { ...(langTranslation.sections ?? {}) };
      const sectionEntry = { ...(sectionsTranslation[sectionId] ?? {}) };
      const sectionContent = { ...(sectionEntry.content ?? {}) };

      sectionContent[field] = value;
      sectionEntry.content = sectionContent;
      sectionsTranslation[sectionId] = sectionEntry;
      langTranslation.sections = sectionsTranslation;
      translations[currentLanguage] = langTranslation;

      return { ...page, translations };
    },
    [currentLanguage, isDefaultLanguage],
  );

  const copyFromDefault = useCallback(
    (page: Page): Page => {
      if (isDefaultLanguage) return page;

      const translations = { ...(page.translations ?? {}) };
      const langTranslation: Translation = { ...(translations[currentLanguage] ?? {}) };

      // Copy every translatable page-level field from the default values.
      for (const field of TRANSLATABLE_PAGE_FIELDS) {
        const val = (page as Record<string, unknown>)[field];
        if (val !== undefined && val !== null && val !== "") {
          (langTranslation as Record<string, unknown>)[field] = val;
        }
      }

      // Copy each section's label/description/content into the nested shape.
      const sectionsTranslation = { ...(langTranslation.sections ?? {}) };
      for (const section of page.sections ?? []) {
        sectionsTranslation[section.id] = {
          ...(sectionsTranslation[section.id] ?? {}),
          label: section.label,
          description: section.description,
          content: { ...(section.content as Record<string, unknown>) },
        };
      }
      langTranslation.sections = sectionsTranslation;
      translations[currentLanguage] = langTranslation;

      return { ...page, translations };
    },
    [currentLanguage, isDefaultLanguage],
  );

  const value = useMemo(
    () => ({
      currentLanguage,
      isDefaultLanguage,
      setLanguage,
      getTranslatedValue,
      getTranslatedSectionContent,
      updateTranslation,
      updateSectionTranslation,
      copyFromDefault,
    }),
    [
      currentLanguage,
      isDefaultLanguage,
      setLanguage,
      getTranslatedValue,
      getTranslatedSectionContent,
      updateTranslation,
      updateSectionTranslation,
      copyFromDefault,
    ],
  );

  return (
    <EditorLanguageContext.Provider value={value}>
      {children}
    </EditorLanguageContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useEditorLanguage(): EditorLanguageContextType {
  const context = useContext(EditorLanguageContext);
  if (!context) {
    throw new Error("useEditorLanguage must be used within an EditorLanguageProvider");
  }
  return context;
}
