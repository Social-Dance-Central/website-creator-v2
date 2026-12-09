import { Target } from "lucide-react";
import { useTranslation } from "react-i18next";

interface KeywordAnalysisProps {
  keyword: string;
  /** The texts that should hold the keyword's words, and whether each does. */
  places: { label: string; found: boolean }[];
}

export const KeywordAnalysis = ({ keyword, places }: KeywordAnalysisProps) => {
  const { t } = useTranslation("editor");

  if (!keyword) {
    return (
      <div className="text-sm text-muted-foreground flex items-center gap-2">
        <Target className="w-4 h-4" />
        <span>{t("Set a focus keyword to see analysis")}</span>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Target className="w-4 h-4 text-chrome-accent" />
        <span className="text-sm font-medium">&ldquo;{keyword}&rdquo;</span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {places.map((place) => (
          <div
            key={place.label}
            className={`text-xs flex items-center gap-1.5 px-2 py-1 rounded ${
              place.found
                ? "bg-green-500/10 text-green-700"
                : "bg-muted/50 text-muted-foreground"
            }`}
          >
            <span
              className={
                place.found ? "text-chrome-confirm" : "text-muted-foreground"
              }
            >
              {place.found ? "✓" : "○"}
            </span>
            {place.label}
          </div>
        ))}
      </div>
    </div>
  );
};
