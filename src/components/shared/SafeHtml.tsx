import { useEffect, useRef, type CSSProperties, type ElementType } from "react";
import { sanitizeStrict, sanitizePermissive, sanitizeEmbed } from "@/lib/sanitize";
import { useAuthorScriptsPolicy } from "@/components/public/AuthorScriptsContext";

interface SafeHtmlProps {
  html: string;
  mode?: "strict" | "permissive" | "embed";
  className?: string;
  style?: CSSProperties;
  /**
   * Element to render the sanitized HTML into. Defaults to "div". Use a heading
   * tag (e.g. "h1"/"h2") for titles so the markup stays valid — a <div> nested
   * inside a heading is invalid HTML. Ignored for embeds with a <style> block,
   * which must render into their shadow-root host div.
   */
  as?: ElementType;
}

// Responsive-media sizing for HTML Block embeds, mirroring the
// `.html-block-content` rules in src/index.css. Page CSS can't cross the shadow
// boundary, so these are re-declared inside the shadow root — but only for HTML
// Block embeds (see EmbedShadow), so Script/Shortcode embeds keep the authored
// size of their iframes/videos as they did before.
const HTML_BLOCK_MEDIA_CSS = `
iframe,video,embed,object{max-width:100%;width:100%;height:auto;aspect-ratio:16/9}
img{max-width:100%;height:auto}
ul{list-style:disc;padding-inline-start:1.5rem}
ol{list-style:decimal;padding-inline-start:1.5rem}
`;

// Renders already-sanitized embed HTML inside an open shadow root so its <style>
// blocks can't leak out and restyle the rest of the page (Tailwind v4 @layer
// means an unlayered global reset like `*{margin:0}` would otherwise beat all
// utilities page-wide). Only used when the embed actually ships a <style>; see
// SafeHtml. Shadow DOM is isolation only — `clean` is already run through
// sanitizeEmbed, so scripts/handlers stay stripped and iframes host-restricted.
function EmbedShadow({
  clean,
  className,
  style,
}: {
  clean: string;
  className?: string;
  style?: CSSProperties;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const isHtmlBlock = (className ?? "").split(/\s+/).includes("html-block-content");
  const baseline = `:host{display:block}${isHtmlBlock ? HTML_BLOCK_MEDIA_CSS : ""}`;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    // `??` keeps this idempotent under StrictMode's double-invoke and re-renders;
    // attachShadow throws if a shadow root already exists.
    const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${baseline}</style>${clean}`;
  }, [clean, baseline]);

  return <div ref={hostRef} className={className} style={style} />;
}

export function SafeHtml({ html, mode = "strict", className, style, as: Tag = "div" }: SafeHtmlProps) {
  // Where author scripts are inert (the editor origin: live preview, /p/:slug, /:slug,
  // /blog), author iframes are sandboxed too: no top-level navigation of the editor tab
  // and no `allow=` permission prompts under the editor's name (SEC-PUB-2), no iframe of
  // the editor itself, and no `target="_top"`/`"_parent"` link (every mode, strict
  // included). The exported site (RUN_AUTHOR_SCRIPTS) keeps them as authored.
  const sandboxIframes = !useAuthorScriptsPolicy().run;
  if (mode === "embed") {
    const clean = sanitizeEmbed(html, { sandboxIframes });
    // A <style> block is the only thing that can leak global CSS out to the page,
    // so isolate in a shadow root only when one is present. Otherwise render in
    // the light DOM, where page CSS (e.g. `prose`, `.html-block-content`) styles
    // the content and sibling scripts in Script/Shortcode sections can still
    // reach it via document.getElementById/querySelector. (A Script/Shortcode
    // embed that ships both a <style> and a script targeting its own markup is
    // the one case still isolated — the inherent trade-off of containing the
    // style.) Match the opening tag, not a stray `<style` in an attribute value.
    if (/<style[\s>]/i.test(clean)) {
      return <EmbedShadow clean={clean} className={className} style={style} />;
    }
    return <Tag className={className} style={style} dangerouslySetInnerHTML={{ __html: clean }} />;
  }
  const clean = mode === "strict" ? sanitizeStrict(html, { sandboxIframes }) : sanitizePermissive(html, { sandboxIframes });
  return <Tag className={className} style={style} dangerouslySetInnerHTML={{ __html: clean }} />;
}
