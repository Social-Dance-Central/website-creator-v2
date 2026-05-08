import React, { createContext, useContext, useState, useCallback, useMemo } from "react";
import type { Page, TranslatablePageContent, SectionContent } from "@/types/page";

interface EditorLanguageContextType {
  /** Currently selected editing language */
  currentLanguage: string;
  /** Set the current editing language */
  setCurrentLanguage: (lang: string) => void;
  /** Whether currently editing in the default language */
  isDefaultLanguage: boolean;
  /** Get translated value for a page field, with fallback to default */
  getTranslatedValue: <K extends keyof TranslatablePageContent>(
    page: Page,
    field: K
  ) => TranslatablePageContent[K] | undefined;
  /** Get translated section content, with fallback to default */
  getTranslatedSectionContent: (
    page: Page,
    sectionId: number,
    field: keyof SectionContent
  ) => SectionContent[keyof SectionContent] | undefined;
  /** Update a translated field for the current language */
  updateTranslation: <K extends keyof TranslatablePageContent>(
    page: Page,
    field: K,
    value: TranslatablePageContent[K]
  ) => Page;
  /** Update a section's translated content */
  updateSectionTranslation: (
    page: Page,
    sectionId: number,
    field: keyof SectionContent,
    value: SectionContent[keyof SectionContent]
  ) => Page;
  /** Copy all content from default language to current language */
  copyFromDefault: (page: Page) => Page;
  /** Check if a field has a translation for current language */
  hasTranslation: (page: Page, field: keyof TranslatablePageContent) => boolean;
}

const EditorLanguageContext = createContext<EditorLanguageContextType | null>(null);

interface EditorLanguageProviderProps {
  children: React.ReactNode;
  defaultLanguage?: string;
}

export const EditorLanguageProvider: React.FC<EditorLanguageProviderProps> = ({
  children,
  defaultLanguage = "en",
}) => {
  const [currentLanguage, setCurrentLanguage] = useState(defaultLanguage);

  const isDefaultLanguage = useMemo(
    () => currentLanguage === defaultLanguage,
    [currentLanguage, defaultLanguage]
  );

  const getTranslatedValue = useCallback(
    <K extends keyof TranslatablePageContent>(
      page: Page,
      field: K
    ): TranslatablePageContent[K] | undefined => {
      if (!page) return undefined;
      if (isDefaultLanguage) {
        return page[field as keyof Page] as TranslatablePageContent[K];
      }
      const translation = page.translations?.[currentLanguage];
      if (translation?.[field] !== undefined) {
        return translation[field];
      }
      // Fallback to default language
      return page[field as keyof Page] as TranslatablePageContent[K];
    },
    [currentLanguage, isDefaultLanguage]
  );

  const getTranslatedSectionContent = useCallback(
    (
      page: Page,
      sectionId: number,
      field: keyof SectionContent
    ): SectionContent[keyof SectionContent] | undefined => {
      const section = page.sections?.find((s) => s.id === sectionId);
      if (!section) return undefined;

      if (isDefaultLanguage) {
        return section.content[field];
      }

      const sectionTranslation = page.translations?.[currentLanguage]?.sections?.[String(sectionId)];
      if (sectionTranslation?.[field] !== undefined) {
        return sectionTranslation[field];
      }
      // Fallback to default
      return section.content[field];
    },
    [currentLanguage, isDefaultLanguage]
  );

  const updateTranslation = useCallback(
    <K extends keyof TranslatablePageContent>(
      page: Page,
      field: K,
      value: TranslatablePageContent[K]
    ): Page => {
      if (isDefaultLanguage) {
        return { ...page, [field]: value };
      }

      const translations = { ...(page.translations || {}) };
      translations[currentLanguage] = {
        ...(translations[currentLanguage] || {}),
        [field]: value,
      };

      return { ...page, translations };
    },
    [currentLanguage, isDefaultLanguage]
  );

  const updateSectionTranslation = useCallback(
    (
      page: Page,
      sectionId: number,
      field: keyof SectionContent,
      value: SectionContent[keyof SectionContent]
    ): Page => {
      if (isDefaultLanguage) {
        const sections = page.sections?.map((s) =>
          s.id === sectionId ? { ...s, content: { ...s.content, [field]: value } } : s
        );
        return { ...page, sections };
      }

      const translations = { ...(page.translations || {}) };
      const langTranslation = { ...(translations[currentLanguage] || {}) };
      const sectionsTranslation = { ...(langTranslation.sections || {}) };

      sectionsTranslation[String(sectionId)] = {
        ...(sectionsTranslation[String(sectionId)] || {}),
        [field]: value,
      };

      langTranslation.sections = sectionsTranslation;
      translations[currentLanguage] = langTranslation;

      return { ...page, translations };
    },
    [currentLanguage, isDefaultLanguage]
  );

  const copyFromDefault = useCallback(
    (page: Page): Page => {
      if (isDefaultLanguage) return page;

      const translatableFields: (keyof TranslatablePageContent)[] = [
        "title",
        "tagline",
        "location_text",
        "main_cta_label",
        "bottom_cta_heading",
        "bottom_cta_description",
        "bottom_cta_label",
        "floating_cta_label",
        "business_name",
        "business_description",
        "business_address",
        "seo_title",
        "seo_description",
        "og_title",
        "og_description",
      ];

      const defaultContent: Partial<TranslatablePageContent> = {};
      for (const field of translatableFields) {
        const value = page[field as keyof Page];
        if (value !== undefined) {
          (defaultContent as Record<string, unknown>)[field] = value;
        }
      }

      // Copy section content (including label and description)
      if (page.sections) {
        const sectionsContent: Record<string, Partial<SectionContent> & { label?: string; description?: string }> = {};
        for (const section of page.sections) {
          sectionsContent[String(section.id)] = {
            ...section.content,
            label: section.label,
            description: section.description || undefined,
          };
        }
        defaultContent.sections = sectionsContent;
      }

      const translations = { ...(page.translations || {}) };
      translations[currentLanguage] = defaultContent;

      return { ...page, translations };
    },
    [currentLanguage, isDefaultLanguage]
  );

  const hasTranslation = useCallback(
    (page: Page, field: keyof TranslatablePageContent): boolean => {
      if (isDefaultLanguage) return true;
      const translation = page.translations?.[currentLanguage];
      return translation?.[field] !== undefined;
    },
    [currentLanguage, isDefaultLanguage]
  );

  const value = useMemo(
    () => ({
      currentLanguage,
      setCurrentLanguage,
      isDefaultLanguage,
      getTranslatedValue,
      getTranslatedSectionContent,
      updateTranslation,
      updateSectionTranslation,
      copyFromDefault,
      hasTranslation,
    }),
    [
      currentLanguage,
      isDefaultLanguage,
      getTranslatedValue,
      getTranslatedSectionContent,
      updateTranslation,
      updateSectionTranslation,
      copyFromDefault,
      hasTranslation,
    ]
  );

  return (
    <EditorLanguageContext.Provider value={value}>
      {children}
    </EditorLanguageContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useEditorLanguage = (): EditorLanguageContextType => {
  const context = useContext(EditorLanguageContext);
  if (!context) {
    throw new Error("useEditorLanguage must be used within an EditorLanguageProvider");
  }
  return context;
};
