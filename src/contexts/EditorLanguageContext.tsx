import React, { createContext, useContext, useState, useCallback, useMemo } from "react";
import type { Page, Translation } from "@/types";

type TranslationKey = keyof Translation;

interface EditorLanguageContextType {
  currentLanguage: string;
  isDefaultLanguage: boolean;
  setLanguage: (lang: string) => void;
  getTranslatedValue: (page: Page, field: TranslationKey) => unknown;
  getTranslatedSectionContent: (page: Page, sectionId: string, field: string) => unknown;
  updateTranslation: (page: Page, field: TranslationKey, value: unknown) => Page;
  updateSectionTranslation: (page: Page, sectionId: string, field: string, value: unknown) => Page;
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

  const value = useMemo(
    () => ({
      currentLanguage,
      isDefaultLanguage,
      setLanguage,
      getTranslatedValue,
      getTranslatedSectionContent,
      updateTranslation,
      updateSectionTranslation,
    }),
    [
      currentLanguage,
      isDefaultLanguage,
      setLanguage,
      getTranslatedValue,
      getTranslatedSectionContent,
      updateTranslation,
      updateSectionTranslation,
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
