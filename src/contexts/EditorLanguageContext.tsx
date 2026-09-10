/**
 * @file EditorLanguageContext.tsx
 * @description Owns the editor's *editing language*: which of the page's enabled
 * languages the translatable panels currently read and write, plus the pure
 * helpers that read a translated value out of a Page and produce the updated Page.
 *
 * Consumed by every translation-aware surface (SEO/Footer/Sections/Pages panels
 * and the EditorLanguageChip). Invariants: the helpers are PURE — they take a
 * Page and return a new Page, they never touch the store, so callers must pass
 * the LIVE page and persist only `{ translations }`. On the default language the
 * writes go to the base fields instead of `translations`.
 */

import React, { createContext, useContext, useState, useCallback, useMemo } from "react";
import type { Page, Translation } from "@/types";
import { TRANSLATABLE_PAGE_FIELD_KEYS } from "@/lib/public/translatable-fields";

type TranslationKey = keyof Translation;
type TranslatablePageField = Exclude<TranslationKey, "sections">;

/**
 * Page-level fields that carry per-language translations, from the shared key list so the schema,
 * the public merge, and this "copy from default" seeding can never drift (previous bug:
 * secondary/cta3/cta4 CTA fields were missing here, so "Copy from default" skipped them).
 */
const TRANSLATABLE_PAGE_FIELDS = TRANSLATABLE_PAGE_FIELD_KEYS as readonly TranslatablePageField[];

interface EditorLanguageContextType {
  currentLanguage: string;
  isDefaultLanguage: boolean;
  setLanguage: (lang: string) => void;
  getTranslatedValue: (page: Page, field: TranslationKey) => unknown;
  getTranslatedSectionContent: (page: Page, sectionId: string, field: string) => unknown;
  /**
   * Read a section's translatable top-level text field (its title/`label` or
   * subtitle/`description`) for the current language, falling back to the
   * default. These live on the section root — NOT inside `content` — so they
   * need their own accessor separate from `getTranslatedSectionContent`.
   */
  getTranslatedSectionField: (
    page: Page,
    sectionId: string,
    field: "label" | "description",
  ) => string | undefined;
  updateTranslation: (page: Page, field: TranslationKey, value: unknown) => Page;
  updateSectionTranslation: (page: Page, sectionId: string, field: string, value: unknown) => Page;
  /**
   * Write a section's translatable top-level text field (`label`/`description`).
   * On the default language it updates the section root; otherwise it writes the
   * per-language override at `translations[lang].sections[id][field]` (top-level,
   * matching the public renderer's merge shape). Returns a new Page.
   */
  updateSectionField: (
    page: Page,
    sectionId: string,
    field: "label" | "description",
    value: string,
  ) => Page;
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

  const getTranslatedSectionField = useCallback(
    (page: Page, sectionId: string, field: "label" | "description"): string | undefined => {
      const section = page.sections?.find((s) => s.id === sectionId);
      if (!section) return undefined;

      if (isDefaultLanguage) {
        return section[field] ?? undefined;
      }

      const sectionTranslation = page.translations?.[currentLanguage]?.sections?.[sectionId];
      const translated = sectionTranslation?.[field];
      if (translated !== undefined) {
        return translated;
      }
      // Fallback to default
      return section[field] ?? undefined;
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

  const updateSectionField = useCallback(
    (page: Page, sectionId: string, field: "label" | "description", value: string): Page => {
      if (isDefaultLanguage) {
        const sections = page.sections?.map((s) =>
          s.id === sectionId ? { ...s, [field]: value } : s,
        );
        return { ...page, sections };
      }

      const translations = { ...(page.translations ?? {}) };
      const langTranslation = { ...(translations[currentLanguage] ?? {}) };
      const sectionsTranslation = { ...(langTranslation.sections ?? {}) };
      const sectionEntry = { ...(sectionsTranslation[sectionId] ?? {}) };

      // label/description are top-level on the section translation (siblings of
      // `content`), matching translationSchema + the public renderer's merge.
      sectionEntry[field] = value;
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
      getTranslatedSectionField,
      updateTranslation,
      updateSectionTranslation,
      updateSectionField,
      copyFromDefault,
    }),
    [
      currentLanguage,
      isDefaultLanguage,
      setLanguage,
      getTranslatedValue,
      getTranslatedSectionContent,
      getTranslatedSectionField,
      updateTranslation,
      updateSectionTranslation,
      updateSectionField,
      copyFromDefault,
    ],
  );

  return (
    <EditorLanguageContext.Provider value={value}>
      {children}
    </EditorLanguageContext.Provider>
  );
}

 
export function useEditorLanguage(): EditorLanguageContextType {
  const context = useContext(EditorLanguageContext);
  if (!context) {
    throw new Error("useEditorLanguage must be used within an EditorLanguageProvider");
  }
  return context;
}
