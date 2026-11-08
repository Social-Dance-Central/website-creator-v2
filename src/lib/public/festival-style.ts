/**
 * @file festival-style.ts
 * @description Shared inline-style helpers for the festival-app sections
 * (Schedule, Teams, Session list): a team's colour, soft colour halos, and
 * the `--neon-glow` variable that drives `.animate-neon-pulse` (src/index.css), and the
 * app's title look. Pure, export-safe.
 */
import type { CSSProperties } from "react";
import type { PublicScheduleTeam } from "./schedule";

/** The page title's neon glow (Pages → page → Title glow), tinted with the theme glow colour. */
export const TITLE_GLOW_SHADOW =
  "0 0 6px color-mix(in srgb, var(--glow-color) 60%, transparent), " +
  "0 0 18px color-mix(in srgb, var(--glow-color) 35%, transparent)";

/**
 * The app's titles (sign in, the account screens, announcements) look like the page titles
 * (Workshops…): the heading font, black, upper case, wide, and the same neon glow when the
 * page has Title glow on (PageChrome publishes it as `--app-title-glow`). Add the size per use.
 */
export const APP_TITLE_CLASS = "font-black uppercase leading-tight tracking-wider";
export const APP_TITLE_STYLE: CSSProperties = { fontFamily: "var(--font-heading)", textShadow: "var(--app-title-glow, none)" };
/** Titles inside a list (each announcement, a banner): the same type, without the glow. */
export const APP_ITEM_TITLE_CLASS = "font-bold uppercase leading-tight tracking-wide";
export const APP_ITEM_TITLE_STYLE: CSSProperties = { fontFamily: "var(--font-heading)" };

/** A team's colour, or the theme accent. */
export function teamColor(team: PublicScheduleTeam): string {
  return team.color ?? "var(--accent)";
}

/** Soft halo in a colour at `percent` opacity. */
export function glow(color: string, blur: number, percent: number): string {
  return `0 0 ${String(blur)}px color-mix(in srgb, ${color} ${String(percent)}%, transparent)`;
}

/** Inline style that tints `.animate-neon-pulse` with a colour. */
export function neonGlowStyle(color: string): CSSProperties {
  return { "--neon-glow": color } as CSSProperties;
}
