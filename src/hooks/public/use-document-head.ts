import { useEffect } from "react";
import { SDC_DEFAULTS } from "@/lib/public/branding-defaults";

interface DocumentHeadOptions {
  /**
   * When `false`, the hook performs no DOM mutation. Used by the shared
   * preview/export renderer (`SectionPagePreview`): in the editor it renders via
   * `createPortal` into an iframe, so effects run against the *parent* editor
   * document — writing there would clobber the editor's own <head>. Disabled in
   * preview, enabled on the published site. Defaults to enabled.
   */
  enabled?: boolean;
  title?: string;
  description?: string;
  favicon?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  ogImageAlt?: string;
  ogType?: string;
  canonicalUrl?: string;
  robotsIndex?: boolean;
  robotsFollow?: boolean;
  twitterCardType?: string;
  enabledLanguages?: string[];
  defaultLanguage?: string;
  currentLanguage?: string;
  fontHeading?: string;
  fontBody?: string;
  themeColor?: string;
}

export const useDocumentHead = (options: DocumentHeadOptions) => {
  useEffect(() => {
    if (options.enabled === false) return;

    if (options.title) {
      document.title = options.title;
    }

    const faviconUrl = options.favicon || SDC_DEFAULTS.favicon;
    const existingFavicon = document.querySelector<HTMLLinkElement>("link[rel='icon']");
    if (existingFavicon !== null) {
      existingFavicon.href = faviconUrl;
    } else {
      const newFavicon = document.createElement("link");
      newFavicon.rel = "icon";
      newFavicon.href = faviconUrl;
      document.head.appendChild(newFavicon);
    }

    if (options.themeColor) {
      updateMetaTag("theme-color", options.themeColor);
    }

    if (options.description) {
      updateMetaTag("description", options.description);
    }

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

    const pageUrl = options.canonicalUrl || window.location.href;
    updateMetaTag("og:url", pageUrl, true);
    updateMetaTag("og:type", options.ogType || "website", true);

    if (options.canonicalUrl) {
      const existingCanonical = document.querySelector<HTMLLinkElement>("link[rel='canonical']");
      if (existingCanonical !== null) {
        existingCanonical.href = options.canonicalUrl;
      } else {
        const newCanonical = document.createElement("link");
        newCanonical.rel = "canonical";
        newCanonical.href = options.canonicalUrl;
        document.head.appendChild(newCanonical);
      }
    } else {
      const canonicalLink = document.querySelector("link[rel='canonical']");
      if (canonicalLink) {
        canonicalLink.remove();
      }
    }

    const robotsIndex = options.robotsIndex !== false;
    const robotsFollow = options.robotsFollow !== false;
    const robotsContent = `${robotsIndex ? 'index' : 'noindex'}, ${robotsFollow ? 'follow' : 'nofollow'}`;
    updateMetaTag("robots", robotsContent);

    const twitterCardType = options.twitterCardType || "summary_large_image";
    updateMetaTag("twitter:card", twitterCardType);

    const existingHreflangs = document.querySelectorAll("link[rel='alternate'][hreflang]");
    existingHreflangs.forEach((link) => { link.remove(); });

    if (options.enabledLanguages && options.enabledLanguages.length > 1) {
      const baseUrl = options.canonicalUrl || window.location.origin + window.location.pathname;
      const defaultLang = options.defaultLanguage || options.enabledLanguages[0];

      options.enabledLanguages.forEach((lang) => {
        const hreflangLink = document.createElement("link");
        hreflangLink.rel = "alternate";
        hreflangLink.hreflang = lang;
        hreflangLink.href = lang === defaultLang
          ? baseUrl
          : `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}lang=${lang}`;
        document.head.appendChild(hreflangLink);
      });

      const xDefaultLink = document.createElement("link");
      xDefaultLink.rel = "alternate";
      xDefaultLink.hreflang = "x-default";
      xDefaultLink.href = baseUrl;
      document.head.appendChild(xDefaultLink);

      const currentLang = options.currentLanguage || defaultLang;
      updateMetaTag("og:locale", getOgLocale(currentLang ?? ""), true);

      const existingLocaleAlternates = document.querySelectorAll('meta[property="og:locale:alternate"]');
      existingLocaleAlternates.forEach((meta) => { meta.remove(); });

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
    options.enabled,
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

  useEffect(() => {
    if (options.enabled === false) return;

    let fontsToLoad: string[] = [];

    if (options.fontHeading && options.fontHeading !== 'Outfit') {
      fontsToLoad.push(options.fontHeading);
    }
    if (options.fontBody && options.fontBody !== 'Inter' && options.fontBody !== options.fontHeading) {
      fontsToLoad.push(options.fontBody);
    }

    fontsToLoad = Array.from(new Set(fontsToLoad));

    document.querySelector('link[data-dynamic-font="typography"]')?.remove();
    document.querySelectorAll('link[data-dynamic-font="preconnect"]').forEach(el => { el.remove(); });

    if (fontsToLoad.length === 0) return;

    // Warm the Google Fonts connections before requesting the stylesheet so the CSS +
    // font files start downloading a beat earlier (mirrors the static-shell preconnect).
    const preconnects: HTMLLinkElement[] = [];
    for (const origin of ['https://fonts.googleapis.com', 'https://fonts.gstatic.com']) {
      const pc = document.createElement('link');
      pc.rel = 'preconnect';
      pc.href = origin;
      if (origin.includes('gstatic')) pc.crossOrigin = 'anonymous';
      pc.setAttribute('data-dynamic-font', 'preconnect');
      document.head.appendChild(pc);
      preconnects.push(pc);
    }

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

    return () => {
      document.querySelector('link[data-dynamic-font="typography"]')?.remove();
      preconnects.forEach(pc => { pc.remove(); });
    };
  }, [options.enabled, options.fontHeading, options.fontBody]);
};

function updateMetaTag(name: string, content: string, isProperty = false) {
  const selector = isProperty
    ? `meta[property="${name}"]`
    : `meta[name="${name}"]`;

  const existingMeta = document.querySelector<HTMLMetaElement>(selector);

  if (existingMeta !== null) {
    existingMeta.content = content;
  } else {
    const newMeta = document.createElement("meta");
    if (isProperty) {
      newMeta.setAttribute("property", name);
    } else {
      newMeta.name = name;
    }
    newMeta.content = content;
    document.head.appendChild(newMeta);
  }
}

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
