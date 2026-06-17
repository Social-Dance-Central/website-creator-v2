/**
 * Decode the handful of HTML entities that can appear in plain-text fields
 * (captions, alt text) imported from the v1 editor, which stored such fields
 * HTML-escaped. v2 renders these as plain React text, which does not decode
 * entities — so without this they show verbatim (e.g. "&amp;").
 *
 * `&amp;` is decoded LAST so that sequences like "&amp;lt;" decode once to
 * "&lt;" rather than cascading to "<".
 */
export function decodeEntities(text: string): string {
  if (!text || !text.includes("&")) return text;
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}
