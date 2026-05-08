import { useState, useEffect, useCallback, useMemo } from "react";
import type { Page, TranslatablePageContent, SectionContent } from "@/types/page";

const LANGUAGE_STORAGE_KEY = "sdc-language";

interface UsePublicLanguageOptions {
  page: Page | null;
  /** Optional: Force a specific language (for editor preview mode) */
  forcedLanguage?: string;
}

interface UsePublicLanguageReturn {
  /** Current active language */
  currentLanguage: string;
  /** Set the current language */
  setLanguage: (lang: string) => void;
  /** Available languages for this page */
  enabledLanguages: string[];
  /** Whether multi-language is enabled */
  hasMultipleLanguages: boolean;
  /** Get translated value for a page field */
  getTranslatedValue: <K extends keyof TranslatablePageContent>(
    field: K
  ) => TranslatablePageContent[K] | undefined;
  /** Get translated section content */
  getTranslatedSectionContent: (
    sectionId: number,
    field: keyof SectionContent
  ) => SectionContent[keyof SectionContent] | undefined;
  /** Get translated page object with merged translations */
  getTranslatedPage: () => Page;
}

/**
 * Detect the best language match from browser settings
 */
const detectBrowserLanguage = (enabledLanguages: string[]): string | null => {
  /* v8 ignore next -- SSR guard: typeof navigator is never "undefined" in jsdom */
  if (typeof navigator === "undefined") return null;
  
  const browserLanguages = navigator.languages || [navigator.language];
  
  for (const browserLang of browserLanguages) {
    // Try exact match first (e.g., "en-US")
    const exactMatch = enabledLanguages.find(
      (lang) => lang.toLowerCase() === browserLang.toLowerCase()
    );
    if (exactMatch) return exactMatch;
    
    // Try base language match (e.g., "en" from "en-US")
    const baseLang = browserLang.split("-")[0].toLowerCase();
    const baseMatch = enabledLanguages.find(
      (lang) => lang.toLowerCase() === baseLang
    );
    if (baseMatch) return baseMatch;
  }
  
  return null;
};

/**
 * Get language from URL query parameter
 */
const getUrlLanguage = (): string | null => {
  /* v8 ignore next -- SSR guard: typeof window is never "undefined" in jsdom */
  if (typeof window === "undefined") return null;
  
  const params = new URLSearchParams(window.location.search);
  return params.get("lang");
};

/**
 * Get language from localStorage
 */
const getStoredLanguage = (): string | null => {
  /* v8 ignore next -- SSR guard: typeof localStorage is never "undefined" in jsdom */
  if (typeof localStorage === "undefined") return null;
  
  try {
    return localStorage.getItem(LANGUAGE_STORAGE_KEY);
  } catch {
    return null;
  }
};

/**
 * Store language preference
 */
const storeLanguage = (lang: string): void => {
  /* v8 ignore next -- SSR guard: typeof localStorage is never "undefined" in jsdom */
  if (typeof localStorage === "undefined") return;
  
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // Ignore storage errors
  }
};

/**
 * Hook for managing public-facing language selection
 */
export const usePublicLanguage = ({ page, forcedLanguage }: UsePublicLanguageOptions): UsePublicLanguageReturn => {
  const enabledLanguages = useMemo(() => page?.enabled_languages || ["en"], [page?.enabled_languages]);
  const defaultLanguage = page?.default_language || "en";
  const hasMultipleLanguages = enabledLanguages.length > 1;

  // Determine initial language with priority:
  // 0. Forced language (editor preview mode) - highest priority
  // 1. URL parameter (?lang=es)
  // 2. localStorage preference
  // 3. Browser language detection
  // 4. Page default language
  const getInitialLanguage = (): string => {
    // Forced language takes highest priority (for editor preview)
    if (forcedLanguage && enabledLanguages.includes(forcedLanguage)) {
      return forcedLanguage;
    }

    // URL parameter takes next priority
    const urlLang = getUrlLanguage();
    if (urlLang && enabledLanguages.includes(urlLang)) {
      return urlLang;
    }

    // Check stored preference
    const storedLang = getStoredLanguage();
    if (storedLang && enabledLanguages.includes(storedLang)) {
      return storedLang;
    }

    // Detect from browser
    const browserLang = detectBrowserLanguage(enabledLanguages);
    if (browserLang) {
      return browserLang;
    }

    // Fall back to default
    return defaultLanguage;
  };

  const [currentLanguage, setCurrentLanguage] = useState<string>(getInitialLanguage);

  // Update language when forcedLanguage changes (editor preview)
  useEffect(() => {
    if (forcedLanguage && enabledLanguages.includes(forcedLanguage)) {
      setCurrentLanguage(forcedLanguage);
    }
  }, [forcedLanguage, enabledLanguages]);

  // Update URL and storage when language changes
  const setLanguage = useCallback((lang: string) => {
    if (!enabledLanguages.includes(lang)) return;
    
    setCurrentLanguage(lang);
    storeLanguage(lang);
    
    // Update URL without reload
    /* v8 ignore next -- SSR guard: typeof window is never "undefined" in jsdom */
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

  // Sync with URL changes (e.g., browser back/forward)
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
    return () => window.removeEventListener("popstate", handlePopState);
  }, [enabledLanguages, defaultLanguage]);

  const isDefaultLanguage = currentLanguage === defaultLanguage;

  const getTranslatedValue = useCallback(
    <K extends keyof TranslatablePageContent>(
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
    [page, currentLanguage, isDefaultLanguage]
  );

  const getTranslatedSectionContent = useCallback(
    (
      sectionId: number,
      field: keyof SectionContent
    ): SectionContent[keyof SectionContent] | undefined => {
      if (!page) return undefined;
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
    [page, currentLanguage, isDefaultLanguage]
  );

  // Get a fully translated page object
  const getTranslatedPage = useCallback((): Page => {
    if (!page) return page as unknown as Page;
    if (isDefaultLanguage) return page;

    const translation = page.translations?.[currentLanguage];
    if (!translation) return page;

    // Merge translated fields
    const translatedPage: Page = {
      ...page,
      title: translation.title ?? page.title,
      tagline: translation.tagline ?? page.tagline,
      location_text: translation.location_text ?? page.location_text,
      main_cta_label: translation.main_cta_label ?? page.main_cta_label,
      bottom_cta_heading: translation.bottom_cta_heading ?? page.bottom_cta_heading,
      bottom_cta_description: translation.bottom_cta_description ?? page.bottom_cta_description,
      bottom_cta_label: translation.bottom_cta_label ?? page.bottom_cta_label,
      floating_cta_label: translation.floating_cta_label ?? page.floating_cta_label,
      business_name: translation.business_name ?? page.business_name,
      business_description: translation.business_description ?? page.business_description,
      business_address: translation.business_address ?? page.business_address,
      seo_title: translation.seo_title ?? page.seo_title,
      seo_description: translation.seo_description ?? page.seo_description,
      og_title: translation.og_title ?? page.og_title,
      og_description: translation.og_description ?? page.og_description,
    };

    // Merge section translations (including label and description)
    if (translation.sections && page.sections) {
      translatedPage.sections = page.sections.map((section) => {
        const sectionTranslation = translation.sections?.[String(section.id)];
        if (!sectionTranslation) return section;

        const { label: tLabel, description: tDesc, ...contentTranslation } = sectionTranslation;
        return {
          ...section,
          label: tLabel ?? section.label,
          description: tDesc ?? section.description,
          content: {
            ...section.content,
            ...contentTranslation,
          },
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
