import { Globe } from "lucide-react";
import { useTranslation } from "react-i18next";

interface SERPPreviewProps {
  title: string;
  description: string;
  url?: string;
  favicon?: string;
}

export const SERPPreview = ({
  title,
  description,
  url,
  favicon,
}: SERPPreviewProps) => {
  const { t } = useTranslation("editor");
  const displayTitle = title || t("Your Page Title");
  const displayDescription =
    description ||
    t("Add a meta description to see how your page will appear in search results...");

  // Google truncates title at ~60 chars and description at ~160 chars
  const truncatedTitle =
    displayTitle.length > 60
      ? displayTitle.slice(0, 57) + "..."
      : displayTitle;
  const truncatedDescription =
    displayDescription.length > 160
      ? displayDescription.slice(0, 157) + "..."
      : displayDescription;

  const hasUrl = url !== undefined && url.trim().length > 0;

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground font-medium">
        {t("Google Search Preview")}
      </p>
      {/* Intentionally a LIGHT sheet in both themes — it is a picture of Google's
          result UI (the #1a0dab title, grey url + favicon are Google's own colours),
          not chrome, so it never inverts. The "Google Search Preview" caption above
          frames it, and border-chrome-line insets it cleanly on the dark ground. */}
      <div className="bg-white rounded-lg p-4 shadow-sm border border-chrome-line">
        <div className="flex items-center gap-2 mb-1">
          {hasUrl ? (
            <>
              {favicon !== undefined ? (
                <img src={favicon} alt="" className="w-4 h-4 rounded-sm" />
              ) : (
                <Globe className="w-4 h-4 text-gray-400" />
              )}
              <span className="text-xs text-gray-600 truncate">{url}</span>
            </>
          ) : (
            <span className="text-xs text-amber-600 italic">
              {t("Set a canonical URL in SEO settings to preview")}
            </span>
          )}
        </div>
        <h3 className="text-lg font-normal hover:underline cursor-pointer leading-tight mb-1 text-[#1a0dab]">
          {truncatedTitle}
        </h3>
        <p className="text-sm leading-snug text-[#545454]">
          {truncatedDescription}
        </p>
      </div>

      <div className="flex gap-4 text-xs">
        <div className="flex items-center gap-1">
          <span className="text-muted-foreground">{t("Title:")}</span>
          <span
            className={`font-medium ${
              displayTitle.length >= 50 && displayTitle.length <= 60
                ? "text-green-600"
                : displayTitle.length > 60
                  ? "text-red-500"
                  : "text-yellow-600"
            }`}
          >
            {String(displayTitle.length)}/60
          </span>
        </div>
        <div className="flex items-center gap-1">
          <span className="text-muted-foreground">{t("Description:")}</span>
          <span
            className={`font-medium ${
              displayDescription.length >= 120 &&
              displayDescription.length <= 160
                ? "text-green-600"
                : displayDescription.length > 160
                  ? "text-red-500"
                  : "text-yellow-600"
            }`}
          >
            {String(displayDescription.length)}/160
          </span>
        </div>
      </div>
    </div>
  );
};
