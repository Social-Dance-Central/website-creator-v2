import { useEffect } from "react";
import { SDC_DEFAULTS } from "@/lib/public/brandingDefaults";

interface DocumentHeadOptions {
  title?: string;
  description?: string;
  favicon?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  ogImageAlt?: string;
  ogType?: string;
  // SEO options
  canonicalUrl?: string;
  robotsIndex?: boolean;
  robotsFollow?: boolean;
  twitterCardType?: string;
  // Multi-language SEO options
  enabledLanguages?: string[];
  defaultLanguage?: string;
  currentLanguage?: string;
  // Font options for dynamic loading
  fontHeading?: string;
  fontBody?: string;
  // Browser chrome color (mobile address bar)
  themeColor?: string;
}

export const useDocumentHead = (options: DocumentHeadOptions) => {
  useEffect(() => {
    // Update page title
    if (options.title) {
      document.title = options.title;
    }

    // Update favicon
    const faviconUrl = options.favicon || SDC_DEFAULTS.favicon;
    let faviconLink = document.querySelector("link[rel='icon']") as HTMLLinkElement;
    if (faviconLink) {
      faviconLink.href = faviconUrl;
    } else {
      faviconLink = document.createElement("link");
      faviconLink.rel = "icon";
      faviconLink.href = faviconUrl;
      document.head.appendChild(faviconLink);
    }

    // Update theme-color (mobile browser address bar color)
    if (options.themeColor) {
      updateMetaTag("theme-color", options.themeColor);
    }

    // Update meta description
    if (options.description) {
      updateMetaTag("description", options.description);
    }

    // Update Open Graph meta tags
    if (options.ogTitle) {
      updateMetaTag("og:title", options.ogTitle, true);
      updateMetaTag("twitter:title", options.ogTitle);
    }
    if (options.ogDescription) {
      updateMetaTag("og:description", options.ogDescription, true);
      updateMetaTag("twitter:description", options.ogDescription);
    }
    if (options.ogImage) {
      updateMetaTag("og:image", options.ogImage, true);
      updateMetaTag("twitter:image", options.ogImage);
    }
    if (options.ogImageAlt) {
      updateMetaTag("og:image:alt", options.ogImageAlt, true);
      updateMetaTag("twitter:image:alt", options.ogImageAlt);
    }

    // Update og:url (canonical or current URL)
    const pageUrl = options.canonicalUrl || window.location.href;
    updateMetaTag("og:url", pageUrl, true);

    // Update og:type
    updateMetaTag("og:type", options.ogType || "website", true);

    // Update canonical URL
    if (options.canonicalUrl) {
      let canonicalLink = document.querySelector("link[rel='canonical']") as HTMLLinkElement;
      if (canonicalLink) {
        canonicalLink.href = options.canonicalUrl;
      } else {
        canonicalLink = document.createElement("link");
        canonicalLink.rel = "canonical";
        canonicalLink.href = options.canonicalUrl;
        document.head.appendChild(canonicalLink);
      }
    } else {
      // Remove canonical if not specified
      const canonicalLink = document.querySelector("link[rel='canonical']");
      if (canonicalLink) {
        canonicalLink.remove();
      }
    }

    // Update robots meta tag
    const robotsIndex = options.robotsIndex !== false;
    const robotsFollow = options.robotsFollow !== false;
    const robotsContent = `${robotsIndex ? 'index' : 'noindex'}, ${robotsFollow ? 'follow' : 'nofollow'}`;
    updateMetaTag("robots", robotsContent);

    // Update Twitter card type
    const twitterCardType = options.twitterCardType || "summary_large_image";
    updateMetaTag("twitter:card", twitterCardType);

    // Multi-language SEO: hreflang tags
    const existingHreflangs = document.querySelectorAll("link[rel='alternate'][hreflang]");
    existingHreflangs.forEach((link) => link.remove());

    if (options.enabledLanguages && options.enabledLanguages.length > 1) {
      const baseUrl = options.canonicalUrl || window.location.origin + window.location.pathname;
      const defaultLang = options.defaultLanguage || options.enabledLanguages[0];

      // Add hreflang for each enabled language
      options.enabledLanguages.forEach((lang) => {
        const hreflangLink = document.createElement("link");
        hreflangLink.rel = "alternate";
        hreflangLink.hreflang = lang;
        // Default language uses base URL, others use ?lang= parameter
        hreflangLink.href = lang === defaultLang 
          ? baseUrl 
          : `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}lang=${lang}`;
        document.head.appendChild(hreflangLink);
      });

      // Add x-default hreflang (points to default language version)
      const xDefaultLink = document.createElement("link");
      xDefaultLink.rel = "alternate";
      xDefaultLink.hreflang = "x-default";
      xDefaultLink.href = baseUrl;
      document.head.appendChild(xDefaultLink);

      // Add og:locale for current language
      const currentLang = options.currentLanguage || defaultLang;
      updateMetaTag("og:locale", getOgLocale(currentLang), true);

      // Add og:locale:alternate for other languages
      const existingLocaleAlternates = document.querySelectorAll('meta[property="og:locale:alternate"]');
      existingLocaleAlternates.forEach((meta) => meta.remove());
      
      options.enabledLanguages
        .filter((lang) => lang !== currentLang)
        .forEach((lang) => {
          const meta = document.createElement("meta");
          meta.setAttribute("property", "og:locale:alternate");
          meta.content = getOgLocale(lang);
          document.head.appendChild(meta);
        });
    }

  }, [
    options.title,
    options.description,
    options.favicon,
    options.ogTitle,
    options.ogDescription,
    options.ogImage,
    options.ogImageAlt,
    options.ogType,
    options.canonicalUrl,
    options.robotsIndex,
    options.robotsFollow,
    options.twitterCardType,
    options.enabledLanguages,
    options.defaultLanguage,
    options.currentLanguage,
    options.themeColor,
  ]);

  // Dynamic Google Fonts loading
  useEffect(() => {
    let fontsToLoad: string[] = [];
    
    // Only load fonts that aren't the hardcoded defaults in index.html
    if (options.fontHeading && options.fontHeading !== 'Outfit') {
      fontsToLoad.push(options.fontHeading);
    }
    if (options.fontBody && options.fontBody !== 'Inter' && options.fontBody !== options.fontHeading) {
      fontsToLoad.push(options.fontBody);
    }
    
    // De-dupe fonts
    fontsToLoad = Array.from(new Set(fontsToLoad));
    
    // Scoped cleanup - only remove the font link created by this hook
    document.querySelector('link[data-dynamic-font="typography"]')?.remove();
    
    if (fontsToLoad.length === 0) return;
    
    // Build Google Fonts URL with + for spaces, weights, and display=swap
    const fontFamilies = fontsToLoad
      .map(font => {
        const gfName = font.trim().replace(/\s+/g, "+");
        return `family=${gfName}:wght@400;500;600;700`;
      })
      .join('&');
    
    const fontLink = document.createElement('link');
    fontLink.rel = 'stylesheet';
    fontLink.href = `https://fonts.googleapis.com/css2?${fontFamilies}&display=swap`;
    fontLink.setAttribute('data-dynamic-font', 'typography');
    document.head.appendChild(fontLink);
    
    // Cleanup on unmount
    return () => {
      document.querySelector('link[data-dynamic-font="typography"]')?.remove();
    };
  }, [options.fontHeading, options.fontBody]);
};

function updateMetaTag(name: string, content: string, isProperty = false) {
  const selector = isProperty 
    ? `meta[property="${name}"]` 
    : `meta[name="${name}"]`;
  
  let meta = document.querySelector(selector) as HTMLMetaElement;
  
  if (meta) {
    meta.content = content;
  } else {
    meta = document.createElement("meta");
    if (isProperty) {
      meta.setAttribute("property", name);
    } else {
      meta.name = name;
    }
    meta.content = content;
    document.head.appendChild(meta);
  }
}

/**
 * Convert ISO 639-1 language code to Open Graph locale format
 * e.g., "en" -> "en_US", "es" -> "es_ES"
 */
function getOgLocale(langCode: string): string {
  const localeMap: Record<string, string> = {
    en: "en_US",
    es: "es_ES",
    pt: "pt_BR",
    fr: "fr_FR",
    de: "de_DE",
    it: "it_IT",
    nl: "nl_NL",
    pl: "pl_PL",
    ru: "ru_RU",
    ja: "ja_JP",
    ko: "ko_KR",
    zh: "zh_CN",
    ar: "ar_SA",
    he: "he_IL",
    tr: "tr_TR",
    sv: "sv_SE",
    no: "nb_NO",
    da: "da_DK",
    fi: "fi_FI",
    el: "el_GR",
  };
  return localeMap[langCode] || `${langCode}_${langCode.toUpperCase()}`;
}
