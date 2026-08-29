import { useState, useEffect, useCallback, useMemo } from "react";
import type { Page, Section, Translation } from "@/types";

const LANGUAGE_STORAGE_KEY = "sdc-language";

type TranslatablePageField = keyof Omit<Translation, "sections">;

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

  const getInitialLanguage = (): string => {
    if (forcedLanguage && enabledLanguages.includes(forcedLanguage)) {
      return forcedLanguage;
    }

    const urlLang = getUrlLanguage();
    if (urlLang && enabledLanguages.includes(urlLang)) {
      return urlLang;
    }

    const storedLang = getStoredLanguage();
    if (storedLang && enabledLanguages.includes(storedLang)) {
      return storedLang;
    }

    const browserLang = detectBrowserLanguage(enabledLanguages);
    if (browserLang) {
      return browserLang;
    }

    return defaultLanguage;
  };

  const [currentLanguage, setCurrentLanguage] = useState<string>(getInitialLanguage);

  useEffect(() => {
    if (forcedLanguage && enabledLanguages.includes(forcedLanguage)) {
      setCurrentLanguage(forcedLanguage);
    }
  }, [forcedLanguage, enabledLanguages]);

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
        setCurrentLanguage(defaultLanguage);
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

    const translatedPage: Page = {
      ...(page as Page),
      title: translation.title ?? (page as Page).title,
      tagline: translation.tagline ?? (page as Page).tagline,
      location_text: translation.location_text ?? (page as Page).location_text,
      main_cta_label: translation.main_cta_label ?? (page as Page).main_cta_label,
      main_cta_target: translation.main_cta_target ?? (page as Page).main_cta_target,
      bottom_cta_heading: translation.bottom_cta_heading ?? (page as Page).bottom_cta_heading,
      bottom_cta_description: translation.bottom_cta_description ?? (page as Page).bottom_cta_description,
      bottom_cta_label: translation.bottom_cta_label ?? (page as Page).bottom_cta_label,
      bottom_cta_target: translation.bottom_cta_target ?? (page as Page).bottom_cta_target,
      floating_cta_label: translation.floating_cta_label ?? (page as Page).floating_cta_label,
      floating_cta_target: translation.floating_cta_target ?? (page as Page).floating_cta_target,
      business_name: translation.business_name ?? (page as Page).business_name,
      business_tagline: translation.business_tagline ?? (page as Page).business_tagline,
      business_description: translation.business_description ?? (page as Page).business_description,
      seo_title: translation.seo_title ?? (page as Page).seo_title,
      seo_description: translation.seo_description ?? (page as Page).seo_description,
    };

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
