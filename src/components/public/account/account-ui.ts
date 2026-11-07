/**
 * @file account-ui.ts
 * @description The Accounts plugin's shared look (the app's own: page background, heading
 * colour, hairline borders, 16px text) and the team lookup the account screens share.
 * Export-safe.
 */
import type { CSSProperties } from "react";
import type { PublicScheduleTeam } from "@/lib/public/schedule";

export const FIELD_STYLE: CSSProperties = {
  backgroundColor: "transparent",
  color: "inherit",
  border: "1px solid color-mix(in srgb, var(--heading-color) 35%, transparent)",
};
export const FIELD_CLASS = "w-full rounded-xl px-4 py-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]";
export const PRIMARY_CLASS = "w-full rounded-full bg-primary px-6 py-3 text-base font-semibold text-primary-foreground disabled:opacity-60";
export const SECONDARY_CLASS = "w-full rounded-full px-6 py-3 text-base font-semibold disabled:opacity-60";
export const LINK_CLASS = "text-base font-medium underline underline-offset-4 disabled:opacity-60";
export const TEXT_SHADOW = "0 1px 3px rgb(0 0 0 / 0.7)";

/** The festival team a person's team name refers to (name, display name or id, case-insensitive). */
export function findTeam(teams: readonly PublicScheduleTeam[], name: string | null | undefined): { team: PublicScheduleTeam; rank: number } | null {
  const key = name?.trim().toLowerCase();
  if (!key) return null;
  const index = teams.findIndex((t) => [t.name, t.fullName, t.id].some((v) => v.trim().toLowerCase() === key));
  const team = index >= 0 ? teams[index] : undefined;
  return team ? { team, rank: index + 1 } : null;
}

/** Initials for the avatar: first letters of the first two words. */
export function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("") || "?";
}
