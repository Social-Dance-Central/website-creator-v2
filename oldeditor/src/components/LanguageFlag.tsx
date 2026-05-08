import type { Language } from "@/lib/languages";

interface LanguageFlagProps {
  language: Language | undefined | null;
  fallback?: string;
}

/**
 * Renders a language flag — either as an inline <img> for languages
 * with a custom flagImage (e.g. Catalan), or as emoji text.
 * Sized via the parent element's font-size (1em).
 */
export const LanguageFlag = ({ language, fallback = "🌐" }: LanguageFlagProps) => {
  if (language?.flagImage) {
    return (
      <img
        src={language.flagImage}
        alt={`${language.name} flag`}
        className="inline-block"
        style={{ height: '1em', width: 'auto', verticalAlign: '-0.1em' }}
      />
    );
  }

  return <>{language?.flag || fallback}</>;
};
