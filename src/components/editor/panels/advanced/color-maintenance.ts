/**
 * @file color-maintenance.ts
 * @description Pure helpers + a hook for AdvancedPanel's "Colour maintenance" action:
 * apply the effective theme text color to every uncolored rich-text field across a
 * page's sections. Ported from v1 `AdvancedSettingsEditor.tsx`.
 */
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { hslToHex } from "@/lib/colors";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import type { Page, Section } from "@/types";
import type { EditorStoreApi } from "@/store";

/**
 * Wraps every uncolored text node of an HTML fragment in a
 * `<span style="color:…">`, leaving any text already inside a colored element
 * untouched. Ported from v1 `AdvancedSettingsEditor.tsx`.
 */
export function applyThemeColorToHtml(html: string, themeColor: string): string {
  if (!html || !themeColor) return html;
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const nodesToWrap: Text[] = [];
  while (walker.nextNode()) {
    const textNode = walker.currentNode as Text;
    if (!textNode.textContent.trim()) continue;
    let parent = textNode.parentElement;
    let hasColor = false;
    while (parent && parent !== doc.body) {
      if (parent.style.color) {
        hasColor = true;
        break;
      }
      parent = parent.parentElement;
    }
    if (!hasColor) nodesToWrap.push(textNode);
  }
  for (const textNode of nodesToWrap) {
    const span = doc.createElement("span");
    span.style.color = themeColor;
    textNode.parentNode?.insertBefore(span, textNode);
    span.appendChild(textNode);
  }
  return doc.body.innerHTML;
}

/**
 * Recolors a single HTML string field across every record of `content[key]`
 * when it is an array of objects; otherwise leaves `content` untouched.
 */
export function recolorArrayField(
  content: Record<string, unknown>,
  key: string,
  field: string,
  themeColor: string,
): void {
  const value = content[key];
  if (!Array.isArray(value)) return;
  content[key] = (value as Record<string, unknown>[]).map((entry) => {
    const fieldValue = entry[field];
    if (typeof fieldValue !== "string") return entry;
    return { ...entry, [field]: applyThemeColorToHtml(fieldValue, themeColor) };
  });
}

/**
 * Applies the theme color to all uncolored rich-text across the supported
 * content fields of every section. Ported from v1.
 */
export function applyThemeColorToSections(sections: Section[], themeColor: string): Section[] {
  return sections.map((section) => {
    const content = { ...section.content } as Record<string, unknown>;
    if (typeof content.text === "string") {
      content.text = applyThemeColorToHtml(content.text, themeColor);
    }
    recolorArrayField(content, "items", "content", themeColor);
    recolorArrayField(content, "testimonials", "content", themeColor);
    recolorArrayField(content, "highlights", "text", themeColor);
    recolorArrayField(content, "tiers", "description", themeColor);
    return { ...section, content } as Section;
  });
}

/**
 * Color Maintenance: apply the effective theme text color to all uncolored
 * text across the current page's sections. The value lands in an inline
 * `style.color`, so HSL triplets are converted to hex first.
 */
export function useThemeColorMaintenance(page: Page, storeApi: EditorStoreApi) {
  const { t } = useTranslation("editor");
  const effectiveColors = useEffectiveColors(page);
  const themeTextColor = effectiveColors.text.startsWith("#")
    ? effectiveColors.text
    : hslToHex(effectiveColors.text);

  const handleApplyThemeColors = (): void => {
    // Recolor the LIVE sections, not the ones captured by this render: writing a
    // whole sections array back from a render snapshot silently reverts every
    // edit made since (C8).
    storeApi.getState().updatePage((live) => ({
      sections: applyThemeColorToSections(live.sections ?? [], themeTextColor),
    }));
    toast.success(t("Theme color applied to all uncolored text"));
  };

  return { themeTextColor, handleApplyThemeColors };
}
