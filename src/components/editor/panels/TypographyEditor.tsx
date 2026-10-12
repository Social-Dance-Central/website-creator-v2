/**
 * @file TypographyEditor.tsx
 * @description Font selectors for heading and body fonts, plus a free-text field for
 * any Google Font family.
 */

import { useState } from "react";
import { Type } from "lucide-react";
import { Input } from "@/components/ui/input";
import { sanitizeFontFamily } from "@/lib/public/google-fonts";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { useTranslation } from "react-i18next";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

const POPULAR_PAIRINGS = [
  { heading: "Outfit", body: "Inter", label: "Modern & Clean" },
  { heading: "Playfair Display", body: "Lato", label: "Elegant" },
  { heading: "Montserrat", body: "Open Sans", label: "Professional" },
  { heading: "Bebas Neue", body: "Roboto", label: "Bold Impact" },
];

const HEADING_FONTS = [
  { value: "Outfit", label: "Outfit", style: "Modern & Clean" },
  { value: "Poppins", label: "Poppins", style: "Geometric" },
  { value: "Montserrat", label: "Montserrat", style: "Professional" },
  { value: "Playfair Display", label: "Playfair Display", style: "Elegant Serif" },
  { value: "Raleway", label: "Raleway", style: "Stylish" },
  { value: "Oswald", label: "Oswald", style: "Bold Condensed" },
  { value: "Dancing Script", label: "Dancing Script", style: "Script/Cursive" },
  { value: "Bebas Neue", label: "Bebas Neue", style: "Impact" },
  { value: "Cormorant Garamond", label: "Cormorant Garamond", style: "Elegant Serif" },
  { value: "DM Sans", label: "DM Sans", style: "Geometric" },
];

const BODY_FONTS = [
  { value: "Inter", label: "Inter", style: "Highly Readable" },
  { value: "Open Sans", label: "Open Sans", style: "Friendly" },
  { value: "Roboto", label: "Roboto", style: "Versatile" },
  { value: "Lato", label: "Lato", style: "Warm & Stable" },
  { value: "Source Sans Pro", label: "Source Sans Pro", style: "Clean" },
  { value: "Nunito", label: "Nunito", style: "Rounded & Soft" },
  { value: "Work Sans", label: "Work Sans", style: "Modern" },
  { value: "DM Sans", label: "DM Sans", style: "Geometric" },
  { value: "Cormorant Garamond", label: "Cormorant Garamond", style: "Elegant Serif" },
];

type FontOption = { value: string; label: string; style: string };

/** The picker's options plus the current font when it is a custom (typed) one, so
 *  the Select trigger can still display it. */
function withCurrent(options: FontOption[], current: string): FontOption[] {
  return options.some((o) => o.value === current)
    ? options
    : [...options, { value: current, label: current, style: "Custom" }];
}

/**
 * Free-text Google Font picker under each Select: any family on fonts.google.com
 * (e.g. "Orbitron"). Commits on Enter/blur (not per keystroke, so the preview does
 * not refetch fonts while typing); the name is sanitized to a family-safe string.
 */
function CustomFontField({ id, current, known, onCommit }: {
  id: string;
  current: string;
  known: FontOption[];
  onCommit: (family: string) => void;
}) {
  const { t } = useTranslation("editor");
  const isCustom = !known.some((o) => o.value === current);
  const [draft, setDraft] = useState(isCustom ? current : "");
  const commit = () => {
    const family = sanitizeFontFamily(draft);
    if (family && family !== current) onCommit(family);
  };
  return (
    <Input
      id={id}
      value={draft}
      onChange={(e) => { setDraft(e.target.value); }}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") commit(); }}
      placeholder={t("Or type any Google Font (e.g. Orbitron)")}
      aria-label={t("Custom Google Font")}
      className="mt-2 h-8 text-xs"
    />
  );
}

interface TypographyEditorProps {
  page: Page;
  storeApi: EditorStoreApi;
  /** Hide the internal "Typography Settings" heading (used when embedded in a
   * PanelGroup, which supplies its own title). Default false keeps standalone use. */
  hideHeading?: boolean;
}

export function TypographyEditor({ page, storeApi, hideHeading = false }: TypographyEditorProps) {
  const { t } = useTranslation("editor");
  const headingFont = page.font_heading ?? "Outfit";
  const bodyFont = page.font_body ?? "Inter";

  return (
    <div className="space-y-4">
      {!hideHeading && (
        <div className="flex items-center gap-2">
          <Type className="h-5 w-5 text-chrome-ink-3" />
          <h3 className="text-base font-semibold">{t("Typography Settings")}</h3>
        </div>
      )}

      <FieldRow
        label={t("Heading Font")}
        htmlFor="font_heading"
        help={t("Used for titles, section headers, and important text")}
      >
        <Select
          value={headingFont}
          onValueChange={(v) => { storeApi.getState().updatePage({ font_heading: v ?? undefined }); }}
        >
          <SelectTrigger id="font_heading">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {withCurrent(HEADING_FONTS, headingFont).map((f) => (
              <SelectItem key={f.value} value={f.value}>
                {/* f.label is a font-family name — never translated. */}
                <span style={{ fontFamily: f.value }}>{f.label}</span>
                <span className="text-chrome-ink-3 ml-2 text-xs">— {t(f.style)}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <CustomFontField
          key={`h-${headingFont}`}
          id="font_heading_custom"
          current={headingFont}
          known={HEADING_FONTS}
          onCommit={(v) => { storeApi.getState().updatePage({ font_heading: v }); }}
        />
      </FieldRow>

      <FieldRow
        label={t("Body Font")}
        htmlFor="font_body"
        help={t("Used for paragraphs, descriptions, and general text")}
      >
        <Select
          value={bodyFont}
          onValueChange={(v) => { storeApi.getState().updatePage({ font_body: v ?? undefined }); }}
        >
          <SelectTrigger id="font_body">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {withCurrent(BODY_FONTS, bodyFont).map((f) => (
              <SelectItem key={f.value} value={f.value}>
                {/* f.label is a font-family name — never translated. */}
                <span style={{ fontFamily: f.value }}>{f.label}</span>
                <span className="text-chrome-ink-3 ml-2 text-xs">— {t(f.style)}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <CustomFontField
          key={`b-${bodyFont}`}
          id="font_body_custom"
          current={bodyFont}
          known={BODY_FONTS}
          onCommit={(v) => { storeApi.getState().updatePage({ font_body: v }); }}
        />
      </FieldRow>

      <div className="p-3 rounded-chrome-lg border border-chrome-line bg-chrome-surface-2 space-y-2">
        <p className="text-xs font-medium">{t("Typography Preview")}</p>
        <h2 className="text-2xl font-bold" style={{ fontFamily: headingFont }}>{t("Heading Example")}</h2>
        <h3 className="text-lg font-semibold" style={{ fontFamily: headingFont }}>{t("Section Header")}</h3>
        <p className="text-sm" style={{ fontFamily: bodyFont }}>
          {t("Body text in {{font}}. Good typography creates hierarchy and improves readability.", { font: bodyFont })}
        </p>
        <p className="text-xs text-chrome-ink-3" style={{ fontFamily: bodyFont }}>
          {t("Secondary text — captions, helper text, and supporting copy.")}
        </p>
      </div>

      {/* Popular Pairings */}
      <div className="p-3 bg-chrome-surface-2 rounded-chrome-lg">
        <p className="text-xs font-medium mb-2">{t("Popular Pairings")}</p>
        <ul className="space-y-1">
          {POPULAR_PAIRINGS.map((pair) => (
            <li key={`${pair.heading}+${pair.body}`}>
              <button
                type="button"
                className="w-full text-left text-xs text-chrome-ink-3 hover:text-chrome-ink transition-colors py-0.5"
                onClick={() => {
                  storeApi.getState().updatePage({ font_heading: pair.heading, font_body: pair.body });
                }}
              >
                {/* pair.heading/pair.body are font-family names — never translated. */}
                • {pair.heading} + {pair.body} ({t(pair.label)})
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
