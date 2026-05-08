import { useState, useRef, useEffect } from "react";
import { Check, ChevronDown } from "lucide-react";
import { toCSS } from "@/lib/public/colorUtils";
import { getLanguageByCode } from "@/lib/public/languages";
import { LanguageFlag } from "@/lib/public/LanguageFlag";

export type LanguageSwitcherStyle = "dropdown" | "flags-only" | "full-names" | "compact";

interface LanguageSwitcherProps {
  currentLanguage: string;
  enabledLanguages: string[];
  onLanguageChange: (lang: string) => void;
  textColor?: string;
  backgroundColor?: string;
  displayStyle?: LanguageSwitcherStyle;
}

export const LanguageSwitcher = ({
  currentLanguage,
  enabledLanguages,
  onLanguageChange,
  textColor = "#FFFFFF",
  backgroundColor = "#0F172A",
  displayStyle = "dropdown",
}: LanguageSwitcherProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const currentLang = getLanguageByCode(currentLanguage);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Close on escape key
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

  // Compact style: cycle through languages on click
  const handleCompactClick = () => {
    const currentIndex = enabledLanguages.indexOf(currentLanguage);
    const nextIndex = (currentIndex + 1) % enabledLanguages.length;
    onLanguageChange(enabledLanguages[nextIndex]);
  };

  // Don't render if only one language
  if (enabledLanguages.length <= 1) {
    return null;
  }

  // FLAGS ONLY STYLE
  if (displayStyle === "flags-only") {
    return (
      <div className="flex items-center gap-1">
        {enabledLanguages.map((langCode) => {
          const lang = getLanguageByCode(langCode);
          const isActive = langCode === currentLanguage;

          return (
            <button
              key={langCode}
              onClick={() => onLanguageChange(langCode)}
              className={`
                text-xl p-1.5 rounded-md transition-all
                ${isActive ? "bg-white/20 scale-110" : "hover:bg-white/10 opacity-70 hover:opacity-100"}
              `}
              aria-label={lang?.name || langCode}
              title={lang?.nativeName || langCode}
            >
              <LanguageFlag language={lang} />
            </button>
          );
        })}
      </div>
    );
  }

  // COMPACT STYLE - Click to cycle
  if (displayStyle === "compact") {
    return (
      <button
        onClick={handleCompactClick}
        className="flex items-center gap-1 px-2 py-1 rounded-md hover:bg-white/10 transition-colors"
        style={{ color: toCSS(textColor) }}
        aria-label="Change language"
        title={`Current: ${currentLang?.nativeName}. Click to change.`}
      >
        <LanguageFlag language={currentLang} className="text-base" />
        <span className="text-xs font-bold">{currentLanguage.toUpperCase()}</span>
      </button>
    );
  }

  // FULL NAMES STYLE
  if (displayStyle === "full-names") {
    return (
      <div ref={dropdownRef} className="relative">
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-2 px-3 py-1.5 rounded-md hover:bg-white/10 transition-colors"
          style={{ color: toCSS(textColor) }}
          aria-label="Select language"
          aria-expanded={isOpen}
          aria-haspopup="listbox"
        >
          <LanguageFlag language={currentLang} className="text-base" />
          <span className="text-sm font-medium">
            {currentLang?.nativeName || currentLanguage}
          </span>
          <ChevronDown 
            className={`h-3.5 w-3.5 transition-transform ${isOpen ? "rotate-180" : ""}`} 
          />
        </button>

        {isOpen && (
          <div
            className="absolute right-0 top-full mt-1 min-w-[180px] rounded-lg shadow-lg border backdrop-blur-md py-1 z-50"
            style={{
              backgroundColor: `${toCSS(backgroundColor)}f0`,
              borderColor: `${toCSS(textColor)}22`,
            }}
            role="listbox"
            aria-label="Language options"
          >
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
                  role="option"
                  aria-selected={isActive}
                >
                  <LanguageFlag language={lang} className="text-lg" />
                  <span className="flex-1 text-sm">
                    {lang?.nativeName || langCode}
                  </span>
                  {isActive && (
                    <Check className="h-4 w-4 opacity-70" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // DEFAULT DROPDOWN STYLE (flag + code)
  return (
    <div ref={dropdownRef} className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1.5 px-2 py-1.5 rounded-md hover:bg-white/10 transition-colors"
        style={{ color: toCSS(textColor) }}
        aria-label="Select language"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
      >
        <LanguageFlag language={currentLang} className="text-base" />
        <span className="hidden sm:inline text-sm font-medium">
          {currentLang?.code.toUpperCase() || currentLanguage.toUpperCase()}
        </span>
        <ChevronDown 
          className={`h-3.5 w-3.5 transition-transform ${isOpen ? "rotate-180" : ""}`} 
        />
      </button>

      {isOpen && (
        <div
          className="absolute right-0 top-full mt-1 min-w-[160px] rounded-lg shadow-lg border backdrop-blur-md py-1 z-50"
          style={{
            backgroundColor: `${toCSS(backgroundColor)}f0`,
            borderColor: `${toCSS(textColor)}22`,
          }}
          role="listbox"
          aria-label="Language options"
        >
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
                role="option"
                aria-selected={isActive}
              >
                <LanguageFlag language={lang} className="text-lg" />
                <span className="flex-1 text-sm">
                  {lang?.nativeName || langCode}
                </span>
                {isActive && (
                  <Check className="h-4 w-4 opacity-70" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};