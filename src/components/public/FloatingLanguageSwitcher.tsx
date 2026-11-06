/**
 * @file FloatingLanguageSwitcher.tsx
 * @description Fixed floating language switcher (bottom-left) rendered when
 * `language_switcher_position === "floating"`. Ported from v1.
 */

import { useState, useRef, useEffect } from "react";
import { Check, X } from "lucide-react";
import { toCSS, withAlpha } from "@/lib/colors";
import { getLanguageByCode } from "@/lib/public/languages";
import { LanguageFlag } from "@/lib/public/LanguageFlag";
import { t } from "@/lib/public/ui-strings";
import type { LanguageSwitcherStyle } from "./navigation/LanguageSwitcher";
import { APP_Z } from "@/components/public/app-layers";

interface FloatingLanguageSwitcherProps {
  currentLanguage: string;
  enabledLanguages: string[];
  onLanguageChange: (lang: string) => void;
  /** Resolved text color string (full CSS color via toCSS) */
  textColor?: string;
  /** Resolved background color string (full CSS color via toCSS) */
  backgroundColor?: string;
  displayStyle?: LanguageSwitcherStyle;
}

export function FloatingLanguageSwitcher({
  currentLanguage,
  enabledLanguages,
  onLanguageChange,
  textColor = "#FFFFFF",
  backgroundColor = "#0F172A",
  displayStyle = "dropdown",
}: FloatingLanguageSwitcherProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const currentLang = getLanguageByCode(currentLanguage);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setIsOpen(false); }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen]);

  const handleSelect = (lang: string) => {
    onLanguageChange(lang);
    setIsOpen(false);
  };

  if (enabledLanguages.length <= 1) return null;

  return (
    <div
      ref={containerRef}
      className={`fixed bottom-4 left-4 ${APP_Z.edge}`}
    >
      {/* Expanded panel */}
      {isOpen && (
        <div
          className="absolute bottom-full left-0 mb-2 min-w-[160px] rounded-lg shadow-xl border backdrop-blur-md py-2"
          style={{
            backgroundColor: withAlpha(backgroundColor, 96),
            borderColor: withAlpha(textColor, 13),
          }}
        >
          <div
            className="flex items-center justify-between px-3 py-1 mb-1 border-b"
            style={{ borderColor: withAlpha(textColor, 8) }}
          >
            <span className="text-xs font-medium opacity-70" style={{ color: toCSS(textColor) }}>
              Language
            </span>
            <button
              onClick={() => { setIsOpen(false); }}
              className="p-0.5 rounded hover:bg-white/10 transition-colors"
              style={{ color: toCSS(textColor) }}
              aria-label={t("chromeCloseLanguageSwitcher", currentLanguage)}
            >
              <X className="h-3 w-3" />
            </button>
          </div>

          {enabledLanguages.map((langCode) => {
            const lang = getLanguageByCode(langCode);
            const isActive = langCode === currentLanguage;
            return (
              <button
                key={langCode}
                onClick={() => { handleSelect(langCode); }}
                className={`w-full flex items-center gap-3 px-3 py-2 text-left transition-colors ${isActive ? "bg-white/10" : "hover:bg-white/5"}`}
                style={{ color: toCSS(textColor) }}
                role="option"
                aria-selected={isActive}
              >
                <LanguageFlag language={lang} className="text-lg" />
                <span className="flex-1 text-sm">
                  {displayStyle === "full-names"
                    ? (lang?.nativeName ?? langCode)
                    : (lang?.code.toUpperCase() ?? langCode)}
                </span>
                {isActive && <Check className="h-4 w-4 opacity-70" />}
              </button>
            );
          })}
        </div>
      )}

      {/* Trigger button */}
      <button
        onClick={() => { setIsOpen(!isOpen); }}
        className={`flex items-center gap-2 px-4 py-3 rounded-full shadow-lg border backdrop-blur-md transition-all duration-200 hover:scale-105 ${isOpen ? "ring-2 ring-white/20" : ""}`}
        style={{
          backgroundColor: withAlpha(backgroundColor, 90),
          borderColor: withAlpha(textColor, 13),
          color: toCSS(textColor),
        }}
        aria-label={t("chromeChangeLanguage", currentLanguage)}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
      >
        <LanguageFlag language={currentLang} className="text-xl" />
        {displayStyle !== "flags-only" && (
          <span className="text-sm font-medium">
            {displayStyle === "full-names"
              ? (currentLang?.nativeName ?? currentLanguage.toUpperCase())
              : (currentLang?.code.toUpperCase() ?? currentLanguage.toUpperCase())}
          </span>
        )}
      </button>
    </div>
  );
}
