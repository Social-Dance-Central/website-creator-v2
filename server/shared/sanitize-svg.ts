import createDOMPurify from "dompurify";
import { JSDOM } from "jsdom";

// This DOM never runs scripts or loads resources. Reuse it across requests.
const svgWindow = new JSDOM("").window;
const purifier = createDOMPurify(svgWindow);
purifier.addHook("uponSanitizeAttribute", (_node, data) => {
  if (["href", "xlink:href", "src"].includes(data.attrName) && !data.attrValue.startsWith("#")) data.keepAttr = false;
  if (/url\s*\(/i.test(data.attrValue) && !/^url\(\s*["']?#[a-zA-Z0-9_-]+["']?\s*\)$/i.test(data.attrValue)) data.keepAttr = false;
});

/** Keep static vector graphics, removing executable markup and external references. */
export function sanitizeSvg(input: Buffer): Buffer {
  if (input.length > 2 * 1024 * 1024) throw new Error("SVG exceeds 2 MB");
  const text = input.toString("utf8");
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error("SVG document declarations are not allowed");
  const document = new svgWindow.DOMParser().parseFromString(text, "image/svg+xml");
  if (document.querySelector("parsererror") || document.documentElement.localName !== "svg") throw new Error("Invalid SVG image");
  const clean = purifier.sanitize(document.documentElement, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ["script", "foreignObject", "style", "animate", "set", "animateMotion", "animateTransform"],
    FORBID_ATTR: ["style"],
    ADD_TAGS: ["use"],
  });
  if (!/^<svg[\s>]/i.test(clean.trim())) throw new Error("Invalid SVG image");
  return Buffer.from(clean);
}
