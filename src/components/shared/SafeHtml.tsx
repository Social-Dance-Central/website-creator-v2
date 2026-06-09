import { useEffect, useRef, type CSSProperties } from "react";
import { sanitizeStrict, sanitizePermissive, sanitizeEmbed } from "@/lib/sanitize";

interface SafeHtmlProps {
  html: string;
  mode?: "strict" | "permissive" | "embed";
  className?: string;
  style?: CSSProperties;
}

// Baseline injected into every embed shadow root. The `.html-block-content`
// rules in index.css can't reach into the shadow tree, so the responsive-media
// sizing is re-declared here (mirrors src/index.css). Inherited properties
// (font-family, color, font-size, line-height) still cross the shadow boundary
// from the host, so plain text keeps the page font and color.
const EMBED_SHADOW_BASELINE = `
:host{display:block}
iframe,video,embed,object{max-width:100%;width:100%;height:auto;aspect-ratio:16/9}
img{max-width:100%;height:auto}
`;

// Renders sanitized embed HTML inside an open shadow root so its <style> blocks
// are fully isolated: page CSS (Tailwind layers, resets) can't reach in, and the
// embed's CSS (e.g. a global `*{margin:0}` reset) can't leak out and break the
// rest of the page. Shadow DOM is isolation only — content is still run through
// sanitizeEmbed, so scripts/handlers stay stripped and iframes host-restricted.
function EmbedShadow({ html, className, style }: Omit<SafeHtmlProps, "mode">) {
  const hostRef = useRef<HTMLDivElement>(null);
  const clean = sanitizeEmbed(html);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    // `??` keeps this idempotent under StrictMode's double-invoke and re-renders;
    // attachShadow throws if a shadow root already exists.
    const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${EMBED_SHADOW_BASELINE}</style>${clean}`;
  }, [clean]);

  return <div ref={hostRef} className={className} style={style} />;
}

export function SafeHtml({ html, mode = "strict", className, style }: SafeHtmlProps) {
  if (mode === "embed") {
    return <EmbedShadow html={html} className={className} style={style} />;
  }
  const clean = mode === "strict" ? sanitizeStrict(html) : sanitizePermissive(html);
  return <div className={className} style={style} dangerouslySetInnerHTML={{ __html: clean }} />;
}
