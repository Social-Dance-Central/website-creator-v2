import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

export interface SEOScoreCategory {
  label: string;
  score: number;
  max: number;
}

interface SEOScoreProps {
  score: number;
  /** The on-page SEO breakdown (Title / Description / Content / Technical, 25 each). */
  breakdown?: {
    title: number;
    description: number;
    content: number;
    technical: number;
  };
  /** Bars for a score with its own parts (labels already translated); replaces `breakdown`. */
  categories?: SEOScoreCategory[];
}

export const SEOScore = ({ score, breakdown, categories: ownCategories }: SEOScoreProps) => {
  const { t } = useTranslation("editor");

  const getScoreColor = (s: number) => {
    if (s >= 80) return "text-green-600";
    if (s >= 60) return "text-yellow-600";
    if (s >= 40) return "text-orange-500";
    return "text-red-500";
  };

  const getProgressColor = (s: number) => {
    if (s >= 80) return "bg-green-500";
    if (s >= 60) return "bg-yellow-500";
    if (s >= 40) return "bg-orange-500";
    return "bg-red-500";
  };

  const categories: SEOScoreCategory[] =
    ownCategories ??
    (breakdown
      ? [
          { label: t("Title"), score: breakdown.title, max: 25 },
          { label: t("Description"), score: breakdown.description, max: 25 },
          { label: t("Content"), score: breakdown.content, max: 25 },
          { label: t("Technical"), score: breakdown.technical, max: 25 },
        ]
      : []);

  const circumference = 220;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <div className="relative w-20 h-20">
          <svg className="w-20 h-20 transform -rotate-90" viewBox="0 0 80 80">
            <circle
              cx="40"
              cy="40"
              r="35"
              stroke="currentColor"
              strokeWidth="6"
              fill="none"
              className="text-muted/30"
            />
            <circle
              cx="40"
              cy="40"
              r="35"
              stroke="currentColor"
              strokeWidth="6"
              fill="none"
              strokeDasharray={`${String((score / 100) * circumference)} ${String(circumference)}`}
              strokeLinecap="round"
              className={getScoreColor(score)}
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            <span className={cn("text-xl font-bold", getScoreColor(score))}>
              {String(score)}
            </span>
          </div>
        </div>
        <div className="flex-1 space-y-2">
          {categories.map((cat) => {
            const pct = cat.max > 0 ? (cat.score / cat.max) * 100 : 0;
            return (
              <div key={cat.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">{cat.label}</span>
                  <span className="font-medium">
                    {String(cat.score)}/{String(cat.max)}
                  </span>
                </div>
                <div className="h-1.5 bg-muted/30 rounded-full overflow-hidden">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      getProgressColor(pct)
                    )}
                    style={{ width: `${String(pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
