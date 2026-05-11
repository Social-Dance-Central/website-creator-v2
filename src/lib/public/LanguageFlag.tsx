import type { Language } from "./languages";

/**
 * Renders a language flag — either as an inline image (for languages with flagImage)
 * or as an emoji character (default).
 */
export const LanguageFlag = ({
  language,
  className,
}: {
  language: Language | undefined;
  className?: string;
}) => {
  if (!language) return <span className={className}>🌐</span>;

  if (language.flagImage) {
    return (
      <img
        src={language.flagImage}
        alt={`${language.name} flag`}
        className={`inline-block align-middle ${className ?? ""}`}
        style={{ height: "1em", width: "1em", objectFit: "contain" }}
      />
    );
  }

  return <span className={className}>{language.flag}</span>;
};
