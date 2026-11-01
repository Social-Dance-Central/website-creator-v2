import { Calendar, MapPin } from "lucide-react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { formatBlogDate } from "@/lib/public/blog-posts";

interface HeroInfoLineProps {
  locationText?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  centered?: boolean;
  animationStyle: string;
  getAnimationSpeedClass: () => string;
  showLocation?: boolean;
  showDates?: boolean;
  /** Custom color for the location/date text + icons. Undefined keeps the default white. */
  infoColor?: string;
}

export function HeroInfoLine({
  locationText,
  startDate,
  endDate,
  centered = true,
  animationStyle,
  getAnimationSpeedClass,
  showLocation = true,
  showDates = true,
  infoColor,
}: HeroInfoLineProps) {
  // Dates follow the page language (Intl, pinned to UTC like the blog dates for SSR/hydration parity).
  const language = usePublicLanguageCode();
  const formatDate = (date: string) => formatBlogDate(date, language, "short");
  // Hidden items stay in the DOM for screen readers (sr-only); with none visible
  // the row takes no space, so it must not add its bottom margin either.
  const anyVisible = (!!locationText && showLocation) || (!!(startDate ?? endDate) && showDates);
  return (
    <div
      className={`flex flex-wrap items-center ${centered ? "justify-center" : "justify-start"} gap-6 ${anyVisible ? "mb-10" : ""} text-white/90 ${animationStyle !== "none" ? "animate-fade-in-up" : ""} ${getAnimationSpeedClass()}`}
      style={{ animationDelay: "0.3s", color: infoColor }}
    >
      {locationText && (
        <div className={`flex items-center gap-2 ${showLocation ? "" : "sr-only"}`}>
          <MapPin className="h-5 w-5" />
          <span>{locationText}</span>
        </div>
      )}

      {(startDate ?? endDate) && (
        <div className={`flex items-center gap-2 ${showDates ? "" : "sr-only"}`}>
          <Calendar className="h-5 w-5" />
          <span>
            {startDate && formatDate(startDate)}
            {startDate && endDate && " - "}
            {endDate && formatDate(endDate)}
          </span>
        </div>
      )}
    </div>
  );
}
