/**
 * @file HeroInfoLine.tsx
 * @description Renders hero location and date info line
 * Extracted from HeroSection.tsx - Phase 6.1
 */

import { Calendar, MapPin } from "lucide-react";
import { format } from "date-fns";

interface HeroInfoLineProps {
  locationText?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  centered?: boolean;
  animationStyle: string;
  getAnimationSpeedClass: () => string;
  /** Whether to visually show location (content remains in DOM for SEO) */
  showLocation?: boolean;
  /** Whether to visually show dates (content remains in DOM for SEO) */
  showDates?: boolean;
}

const formatDate = (date: string) => {
  try {
    return format(new Date(date), "MMM d, yyyy");
  } catch {
    return "";
  }
};

export const HeroInfoLine = ({
  locationText,
  startDate,
  endDate,
  centered = true,
  animationStyle,
  getAnimationSpeedClass,
  showLocation = true,
  showDates = true,
}: HeroInfoLineProps) => (
  <div 
    className={`flex flex-wrap items-center ${centered ? "justify-center" : "justify-start"} gap-6 mb-10 text-white/90 ${animationStyle !== "none" ? "animate-fade-in-up" : ""} ${getAnimationSpeedClass()}`}
    style={{ animationDelay: "0.3s" }}
  >
    {locationText && (
      <div className={`flex items-center gap-2 ${showLocation ? "" : "sr-only"}`}>
        <MapPin className="h-5 w-5" />
        <span>{locationText}</span>
      </div>
    )}
    
    {(startDate || endDate) && (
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
