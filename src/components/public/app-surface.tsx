/**
 * @file app-surface.tsx
 * @description The look the festival app's floating UI shares (the Notifications plugin and the Accounts sheet) — the bell's
 * outcome bubble, the announcements inbox and the in-app banners — taken from the app's
 * own chrome (the glass menu pills and the compact footer's buttons): the page
 * background (solid, for contrast), the heading colour, a hairline border and the glass
 * menu's shadow, at a readable 16px. Plus the icon of each announcement type, and its
 * mark: the type's name, or a house announcement's house name in the house's colour
 * (schema 25). Export-safe.
 */
import type { CSSProperties } from "react";
import { CalendarClock, Megaphone, Shield, TriangleAlert } from "lucide-react";
import { announcementTeamColor, type AnnouncementKind } from "@shared/announcement-kinds";
import { t, type UiStringKey } from "@/lib/public/ui-strings";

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
  team: "notifyKindTeam",
};

/** What the app needs to name an announcement: its type, and its house for a house announcement. */
export interface AnnouncementLike {
  kind: AnnouncementKind;
  team?: string;
  teamColor?: string;
}

/**
 * How an announcement is named above its title: nothing for info, the type's name (urgent in
 * red), or the house's name in the house's colour (the theme accent when it has none).
 */
export function announcementMark(a: AnnouncementLike, lang: string): { label: string; color?: string } | null {
  if (a.kind === "info") return null;
  if (a.kind === "urgent") return { label: t(KIND_LABEL_KEY.urgent, lang), color: URGENT_COLOR };
  if (a.kind === "team") return { label: a.team || t(KIND_LABEL_KEY.team, lang), color: announcementTeamColor(a.teamColor) ?? "var(--accent)" };
  return { label: t(KIND_LABEL_KEY[a.kind], lang) };
}

/** The icon of an announcement type (decorative: the type is also written out where it matters); a house's shield in its colour. */
export function AnnouncementKindIcon({ kind, teamColor, className }: { kind: AnnouncementKind; teamColor?: string; className?: string }) {
  if (kind === "urgent") return <TriangleAlert aria-hidden className={className} style={{ color: URGENT_COLOR }} />;
  if (kind === "schedule") return <CalendarClock aria-hidden className={className} />;
  if (kind === "team") return <Shield aria-hidden className={className} style={{ color: announcementTeamColor(teamColor) ?? "var(--accent)" }} />;
  return <Megaphone aria-hidden className={className} />;
}
