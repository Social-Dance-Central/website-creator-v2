import { useEffect } from "react";

interface ThemeFontsOptions {
  /**
   * When `false`, the hook performs no DOM mutation. Mirrors
   * {@link useDocumentHead}'s `enabled` gate: the shared preview/export renderer
   * mounts via `createPortal` into an editor iframe, so effects run against the
   * *parent* editor document — writing there would clobber the editor's own
   * <head>. Disabled in preview, enabled on the published site.
   */
  enabled?: boolean;
  fontHeading?: string;
  fontBody?: string;
}

/**
 * Injects the brand Google Fonts stylesheet at runtime.
 *
 * The exported/published site bakes only the Google Fonts `preconnect` into its
 * static shell (see server/worker/templates/scaffold.ts); the actual
 * `<link rel="stylesheet">` is appended here, client-side, so every page that
 * renders brand typography must call this hook. Both the sub-page renderer
 * (via {@link useDocumentHead}) and the home-page renderer (`PublicLanding`)
 * rely on it — the home page used to omit it, so `/` shipped with system fonts
 * while `/:slug` loaded the brand faces.
 */
export const useThemeFonts = (options: ThemeFontsOptions) => {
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
