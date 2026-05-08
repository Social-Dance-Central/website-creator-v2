import { useState, useRef, useEffect } from "react";
import { Check, X } from "lucide-react";
import { toCSS } from "@/lib/public/colorUtils";
import { getLanguageByCode } from "@/lib/public/languages";
import { LanguageFlag } from "@/lib/public/LanguageFlag";
import type { LanguageSwitcherStyle } from "./LanguageSwitcher";

interface FloatingLanguageSwitcherProps {
  currentLanguage: string;
  enabledLanguages: string[];
  onLanguageChange: (lang: string) => void;
  textColor?: string;
  backgroundColor?: string;
  displayStyle?: LanguageSwitcherStyle;
}

export const FloatingLanguageSwitcher = ({
  currentLanguage,
  enabledLanguages,
  onLanguageChange,
  textColor = "#FFFFFF",
  backgroundColor = "#0F172A",
  displayStyle = "dropdown",
}: FloatingLanguageSwitcherProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const currentLang = getLanguageByCode(currentLanguage);

  // Close when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Close on escape
  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, []);

  const handleSelect = (lang: string) => {
    onLanguageChange(lang);
    setIsOpen(false);
  };

  // Don't render if only one language
  if (enabledLanguages.length <= 1) {
    return null;
  }

  return (
    <div
      ref={containerRef}
      className="fixed bottom-4 left-4 z-50"
    >
      {/* Expanded Panel */}
      {isOpen && (
        <div
          className="absolute bottom-full left-0 mb-2 min-w-[160px] rounded-lg shadow-xl border backdrop-blur-md py-2 animate-in slide-in-from-bottom-2 duration-200"
          style={{
            backgroundColor: `${toCSS(backgroundColor)}f5`,
            borderColor: `${toCSS(textColor)}22`,
          }}
        >
          <div className="flex items-center justify-between px-3 py-1 mb-1 border-b" style={{ borderColor: `${toCSS(textColor)}15` }}>
            <span className="text-xs font-medium opacity-70" style={{ color: toCSS(textColor) }}>
              Language
            </span>
            <button
              onClick={() => setIsOpen(false)}
              className="p-0.5 rounded hover:bg-white/10 transition-colors"
              style={{ color: toCSS(textColor) }}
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
                onClick={() => handleSelect(langCode)}
                className={`
                  w-full flex items-center gap-3 px-3 py-2 text-left transition-colors
                  ${isActive ? "bg-white/10" : "hover:bg-white/5"}
                `}
                style={{ color: toCSS(textColor) }}
              >
                <LanguageFlag language={lang} className="text-lg" />
                <span className="flex-1 text-sm">
                  {displayStyle === "full-names" ? lang?.nativeName : (lang?.code.toUpperCase() || langCode)}
                </span>
                {isActive && (
                  <Check className="h-4 w-4 opacity-70" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Floating Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`
          flex items-center gap-2 px-4 py-3 rounded-full shadow-lg border backdrop-blur-md
          transition-all duration-200 hover:scale-105
          ${isOpen ? "ring-2 ring-white/20" : ""}
        `}
        style={{
          backgroundColor: `${toCSS(backgroundColor)}e5`,
          borderColor: `${toCSS(textColor)}22`,
          color: toCSS(textColor),
        }}
        aria-label="Change language"
        aria-expanded={isOpen}
      >
        <LanguageFlag language={currentLang} className="text-xl" />
        {displayStyle !== "flags-only" && (
          <span className="text-sm font-medium">
            {displayStyle === "full-names" 
              ? currentLang?.nativeName 
              : currentLang?.code.toUpperCase() || currentLanguage.toUpperCase()
            }
          </span>
        )}
      </button>
    </div>
  );
};