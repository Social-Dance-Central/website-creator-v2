/**
 * @file festival-style.ts
 * @description Shared inline-style helpers for the festival-app sections
 * (Schedule, Teams, Session list): a team's colour, soft colour halos, and
 * the `--neon-glow` variable that drives `.animate-neon-pulse` (src/index.css).
 * Pure, export-safe.
 */
import type { CSSProperties } from "react";
import type { PublicScheduleTeam } from "./schedule";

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
