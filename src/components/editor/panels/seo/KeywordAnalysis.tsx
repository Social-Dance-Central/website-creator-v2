import { Target, AlertTriangle, CheckCircle2 } from "lucide-react";
import { useTranslation } from "react-i18next";

interface KeywordAnalysisProps {
  keyword: string;
  occurrences: {
    title: boolean;
    description: boolean;
    heroTitle: boolean;
    tagline: boolean;
  };
  density: number;
}

export const KeywordAnalysis = ({
  keyword,
  occurrences,
  density,
}: KeywordAnalysisProps) => {
  const { t } = useTranslation("editor");

  if (!keyword) {
    return (
      <div className="text-sm text-muted-foreground flex items-center gap-2">
        <Target className="w-4 h-4" />
        <span>{t("Set a focus keyword to see analysis")}</span>
      </div>
    );
  }

  const getDensityStatus = () => {
    if (density < 0.5)
      return { color: "text-yellow-600", label: t("Low"), icon: AlertTriangle };
    if (density > 3)
      return { color: "text-red-500", label: t("High"), icon: AlertTriangle };
    return { color: "text-green-600", label: t("Optimal"), icon: CheckCircle2 };
  };

  const densityStatus = getDensityStatus();
  const DensityIcon = densityStatus.icon;

  const locations = [
    { key: "title", label: t("Keyword in Title"), found: occurrences.title },
    {
      key: "description",
      label: t("Keyword in Description"),
      found: occurrences.description,
    },
    {
      key: "heroTitle",
      label: t("Keyword in Hero"),
      found: occurrences.heroTitle,
    },
    {
      key: "tagline",
      label: t("Keyword in Tagline"),
      found: occurrences.tagline,
    },
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Target className="w-4 h-4 text-chrome-accent" />
          <span className="text-sm font-medium">&ldquo;{keyword}&rdquo;</span>
        </div>
        <div className={`flex items-center gap-1 text-xs ${densityStatus.color}`}>
          <DensityIcon className="w-3 h-3" />
          <span>
            {density.toFixed(1)}% ({densityStatus.label})
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {locations.map((loc) => (
          <div
            key={loc.key}
            className={`text-xs flex items-center gap-1.5 px-2 py-1 rounded ${
              loc.found
                ? "bg-green-500/10 text-green-700"
                : "bg-muted/50 text-muted-foreground"
            }`}
          >
            <span
              className={
                loc.found ? "text-chrome-confirm" : "text-muted-foreground"
              }
            >
              {loc.found ? "✓" : "○"}
            </span>
            {loc.label}
          </div>
        ))}
      </div>
    </div>
  );
};
