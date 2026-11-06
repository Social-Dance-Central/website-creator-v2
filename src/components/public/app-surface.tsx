/**
 * @file app-surface.tsx
 * @description The look the festival app's floating UI shares (the Notifications plugin and the Accounts sheet) — the bell's
 * outcome bubble, the announcements inbox and the in-app banners — taken from the app's
 * own chrome (the glass menu pills and the compact footer's buttons): the page
 * background (solid, for contrast), the heading colour, a hairline border and the glass
 * menu's shadow, at a readable 16px. Plus the icon of each announcement type. Export-safe.
 */
import type { CSSProperties } from "react";
import { CalendarClock, Megaphone, TriangleAlert } from "lucide-react";
import type { AnnouncementKind } from "@shared/announcement-kinds";
import type { UiStringKey } from "@/lib/public/ui-strings";

export const APP_SURFACE_STYLE: CSSProperties = {
  backgroundColor: "var(--background)",
  color: "var(--heading-color)",
  border: "1px solid color-mix(in srgb, var(--heading-color) 25%, transparent)",
  boxShadow: "0 6px 20px rgba(0,0,0,0.35)",
};

/** A hairline divider in the heading colour (rows of the inbox). */
export const APP_HAIRLINE = "color-mix(in srgb, var(--heading-color) 15%, transparent)";

/** The urgent type's mark: a red that reads on light and dark festival themes alike. */
export const URGENT_COLOR = "#E5484D";

export const KIND_LABEL_KEY: Record<AnnouncementKind, UiStringKey> = {
  info: "notifyKindInfo",
  schedule: "notifyKindSchedule",
  urgent: "notifyKindUrgent",
};

/** The icon of an announcement type (decorative: the type is also written out where it matters). */
export function AnnouncementKindIcon({ kind, className }: { kind: AnnouncementKind; className?: string }) {
  if (kind === "urgent") return <TriangleAlert aria-hidden className={className} style={{ color: URGENT_COLOR }} />;
  if (kind === "schedule") return <CalendarClock aria-hidden className={className} />;
  return <Megaphone aria-hidden className={className} />;
}
