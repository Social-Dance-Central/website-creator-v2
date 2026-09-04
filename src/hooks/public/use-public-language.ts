import { useState, useEffect, useCallback, useMemo } from "react";
import type { Page, Section, Translation } from "@/types";
import { TRANSLATABLE_PAGE_FIELD_KEYS } from "@/lib/public/translatable-fields";

const LANGUAGE_STORAGE_KEY = "sdc-language";

type TranslatablePageField = keyof Omit<Translation, "sections">;

// Page-level translatable fields, from the shared zod-free key list (see translatable-fields.ts).
// Using the plain list — not the zod schema — keeps this export-bundled hook free of a zod import.
const TRANSLATABLE_PAGE_FIELDS = TRANSLATABLE_PAGE_FIELD_KEYS as readonly TranslatablePageField[];

interface UsePublicLanguageOptions {
  page: Page | Partial<Page> | null;
  forcedLanguage?: string;
}

interface UsePublicLanguageReturn {
  currentLanguage: string;
  setLanguage: (lang: string) => void;
  enabledLanguages: string[];
  hasMultipleLanguages: boolean;
  getTranslatedValue: <K extends TranslatablePageField>(
    field: K
  ) => Translation[K] | undefined;
  getTranslatedSectionContent: (
    sectionId: string,
    field: string
  ) => unknown;
  getTranslatedPage: () => Page;
}

const detectBrowserLanguage = (enabledLanguages: string[]): string | null => {
  if (typeof navigator === "undefined") return null;

  const browserLanguages = navigator.languages.length > 0 ? navigator.languages : [navigator.language];

  for (const browserLang of browserLanguages) {
    const exactMatch = enabledLanguages.find(
      (lang) => lang.toLowerCase() === browserLang.toLowerCase()
    );
    if (exactMatch) return exactMatch;

    const baseLang = (browserLang.split("-")[0] ?? browserLang).toLowerCase();
    const baseMatch = enabledLanguages.find(
      (lang) => lang.toLowerCase() === baseLang
    );
    if (baseMatch) return baseMatch;
  }

  return null;
};

const getUrlLanguage = (): string | null => {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  return params.get("lang");
};

const getStoredLanguage = (): string | null => {
  if (typeof localStorage === "undefined") return null;
  try {
    return localStorage.getItem(LANGUAGE_STORAGE_KEY);
  } catch {
    return null;
  }
};

const storeLanguage = (lang: string): void => {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // Ignore storage errors
  }
};

export const usePublicLanguage = ({ page, forcedLanguage }: UsePublicLanguageOptions): UsePublicLanguageReturn => {
  const defaultLanguage = page?.default_language || "en";
  // When a page has no explicit enabled_languages, fall back to its OWN default language — not a
  // hardcoded "en". Otherwise a Spanish-only site (default_language "es", enabled_languages unset)
  // would resolve enabledLanguages to ["en"], and browser-language detection would then match an
  // English browser to "en" and render all UI chrome (cookie banner, badges…) in English despite
  // the site being Spanish.
  const enabledLanguages = useMemo(
    () => (page?.enabled_languages?.length ? page.enabled_languages : [defaultLanguage]),
    [page?.enabled_languages, defaultLanguage],
  );
  const hasMultipleLanguages = enabledLanguages.length > 1;

  // First render must be DETERMINISTIC — identical on the server (static prerender of
  // exported sites) and on the client's hydration pass — or React throws a hydration
  // mismatch. So the initializer resolves only `forcedLanguage` (editor preview) or the
  // page default; the visitor's real language (URL ?lang → stored → browser) is applied
  // AFTER mount in the effect below. Rendering the default first is also the SEO-correct
  // choice for the prerendered HTML that crawlers read.
  const getInitialLanguage = (): string => {
    if (forcedLanguage && enabledLanguages.includes(forcedLanguage)) {
      return forcedLanguage;
    }

    // Never return a language that isn't enabled — otherwise the switcher can't highlight or
    // return to it. `enabledLanguages` is guaranteed non-empty (falls back to [defaultLanguage]).
    return enabledLanguages.includes(defaultLanguage)
      ? defaultLanguage
      : (enabledLanguages[0] ?? defaultLanguage);
  };

  const [currentLanguage, setCurrentLanguage] = useState<string>(getInitialLanguage);

  useEffect(() => {
    if (forcedLanguage && enabledLanguages.includes(forcedLanguage)) {
      setCurrentLanguage(forcedLanguage);
    }
  }, [forcedLanguage, enabledLanguages]);

  // Client-only: after hydration, switch to the visitor's actual language preference.
  // Skipped when `forcedLanguage` drives the language (editor preview).
  useEffect(() => {
    if (forcedLanguage) return;
    const detected =
      getUrlLanguage() ?? getStoredLanguage() ?? detectBrowserLanguage(enabledLanguages);
    if (detected && enabledLanguages.includes(detected)) {
      setCurrentLanguage((prev) => (prev === detected ? prev : detected));
    }
  }, [enabledLanguages, forcedLanguage]);

  const setLanguage = useCallback((lang: string) => {
    if (!enabledLanguages.includes(lang)) return;

    setCurrentLanguage(lang);
    storeLanguage(lang);

    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (lang === defaultLanguage) {
        url.searchParams.delete("lang");
      } else {
        url.searchParams.set("lang", lang);
      }
      window.history.replaceState({}, "", url.toString());
    }
  }, [enabledLanguages, defaultLanguage]);

  useEffect(() => {
    const handlePopState = () => {
      const urlLang = getUrlLanguage();
      if (urlLang && enabledLanguages.includes(urlLang)) {
        setCurrentLanguage(urlLang);
      } else if (!urlLang) {
        setCurrentLanguage(
          enabledLanguages.includes(defaultLanguage)
            ? defaultLanguage
            : (enabledLanguages[0] ?? defaultLanguage),
        );
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => { window.removeEventListener("popstate", handlePopState); };
  }, [enabledLanguages, defaultLanguage]);

  const isDefaultLanguage = currentLanguage === defaultLanguage;

  const getTranslatedValue = useCallback(
    <K extends TranslatablePageField>(
      field: K
    ): Translation[K] | undefined => {
      if (!page) return undefined;

      if (isDefaultLanguage) {
        return (page as Record<string, unknown>)[field] as Translation[K];
      }

      const translation = page.translations?.[currentLanguage];
      if (translation?.[field] !== undefined) {
        return translation[field];
      }

      return (page as Record<string, unknown>)[field] as Translation[K];
    },
    [page, currentLanguage, isDefaultLanguage]
  );

  const getTranslatedSectionContent = useCallback(
    (sectionId: string, field: string): unknown => {
      if (!page) return undefined;
      const section = page.sections?.find((s: Section) => s.id === sectionId);
      if (!section) return undefined;

      if (isDefaultLanguage) {
        return (section.content as Record<string, unknown>)[field];
      }

      const sectionTranslation = page.translations?.[currentLanguage]?.sections?.[sectionId];
      const stContent = sectionTranslation?.content;
      if (stContent?.[field] !== undefined) {
        return stContent[field];
      }

      return (section.content as Record<string, unknown>)[field];
    },
    [page, currentLanguage, isDefaultLanguage]
  );

  const getTranslatedPage = useCallback((): Page => {
    if (!page) return page as unknown as Page;
    if (isDefaultLanguage) return page as Page;

    const translation = page.translations?.[currentLanguage];
    if (!translation) return page as Page;

    // Merge every schema-defined translatable page field (see TRANSLATABLE_PAGE_FIELDS) so new
    // translatable fields are picked up automatically. `?? base` keeps the default-language value
    // when a translation is absent.
    const translatedPage: Page = { ...(page as Page) };
    const basePage = page as Record<string, unknown>;
    const translationRecord = translation as Record<string, unknown>;
    for (const field of TRANSLATABLE_PAGE_FIELDS) {
      (translatedPage as Record<string, unknown>)[field] =
        translationRecord[field] ?? basePage[field];
    }

    if (translation.sections && page.sections) {
      translatedPage.sections = (page.sections ?? []).map((section: Section) => {
        const sectionTranslation = translation.sections?.[section.id];
        if (!sectionTranslation) return section;

        const { label: tLabel, description: tDesc, content: tContent } = sectionTranslation;
        return {
          ...section,
          label: tLabel ?? section.label,
          description: tDesc ?? section.description,
          content: tContent
            ? { ...section.content, ...tContent }
            : section.content,
        };
      });
    }

    return translatedPage;
  }, [page, currentLanguage, isDefaultLanguage]);

  return {
    currentLanguage,
    setLanguage,
    enabledLanguages,
    hasMultipleLanguages,
    getTranslatedValue,
    getTranslatedSectionContent,
    getTranslatedPage,
  };
};
