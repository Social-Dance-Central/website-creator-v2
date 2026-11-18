/**
 * @file PersonPass.tsx
 * @description What the door needs to see at a glance on `/manage`: the person's pass as a
 * big band in its own colour (Full pass blue, Battle pass purple, …: the same colour for the
 * same pass everywhere; an Artist or Quest Dancer ticket reads "Artist · Full pass"), their team in its house colour (the page's schedule teams) and
 * their dance role. Shared by the person (AttendeeDetail) and the scan result. Export-safe.
 */
import { createContext, useContext, type CSSProperties } from "react";
import type { Attendee, Ticket } from "@/lib/public/organizer-api";
import type { PublicScheduleArtist, PublicScheduleTeam } from "@/lib/public/schedule";
import { findTeam } from "@/components/public/account/account-ui";
import { fullPassRoleOf, ticketPassKind, useManageText } from "./manage-ui";

/** The festival's teams (with their colours), from the page the app was published with. */
export const ManageTeamsContext = createContext<readonly PublicScheduleTeam[]>([]);

/** The festival's artists (with their photos), from the page the app was published with: an artist's public-profile preview shows the same photo as the schedule and the poster. */
export const ManageArtistsContext = createContext<readonly PublicScheduleArtist[]>([]);

/** Dark enough for white text (WCAG AA): known passes by name, any other by a stable pick. */
const PASS_COLORS: readonly [RegExp, string][] = [
  [/full/i, "#1d4ed8"],
  [/battle/i, "#a21caf"],
  [/party|social/i, "#b45309"],
  [/day/i, "#0f766e"],
];
const OTHER_PASS_COLORS = ["#be123c", "#4d7c0f", "#6d28d9", "#334155"] as const;

/** A pass's band colour: the same colour for the same pass on every screen. */
export function passKindColor(kind: string): string {
  const known = PASS_COLORS.find(([pattern]) => pattern.test(kind));
  if (known) return known[1];
  let hash = 0;
  for (const ch of kind.trim().toLowerCase()) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return OTHER_PASS_COLORS[hash % OTHER_PASS_COLORS.length] ?? "#334155";
}

/**
 * The passes to show, each as its label and the pass kind that picks its colour: the pass kinds
 * of the valid tickets ("Artist · Full pass" for an Artist or Quest Dancer ticket), else their
 * ticket types.
 */
export function passesOf(tickets: readonly Ticket[]): { label: string; kind: string }[] {
  const passes = new Map<string, { label: string; kind: string }>();
  const add = (label: string, kind: string) => {
    if (!passes.has(label.toLowerCase())) passes.set(label.toLowerCase(), { label, kind });
  };
  for (const t of tickets) {
    const kind = ticketPassKind(t);
    const role = kind ? fullPassRoleOf(t) : null;
    if (kind) add(role ? `${role} · ${kind}` : kind, kind);
  }
  // A plain pass the person also holds says nothing more than their Artist or Quest Dancer one.
  const roles = [...passes.values()].filter((p) => p.label !== p.kind);
  for (const p of roles) passes.delete(p.kind.toLowerCase());
  if (passes.size) return [...passes.values()];
  for (const t of tickets) {
    const type = t.status === "valid" ? t.ticket_type?.trim() : "";
    if (type) add(type, type);
  }
  return [...passes.values()];
}

/** The person's passes as coloured bands, then their team (house colour) and dance role as big tiles. */
export function PersonPass({ attendee, tickets, testId }: { attendee: Attendee; tickets: readonly Ticket[]; testId?: string }) {
  const text = useManageText();
  const teams = useContext(ManageTeamsContext);
  const passes = passesOf(tickets);
  const team = attendee.team?.trim();
  const role = attendee.dance_role?.trim();
  if (!passes.length && !team && !role) return null;
  const color = findTeam(teams, team)?.color;
  const teamStyle: CSSProperties | undefined = color
    ? { borderColor: color, background: `color-mix(in srgb, ${color} 18%, transparent)` }
    : undefined;
  const tile = "min-w-0 rounded-xl border-2 border-border px-3 py-2";

  return (
    <div className="flex flex-col gap-2" data-testid={testId}>
      {passes.map(({ label, kind }) => (
        <p
          key={label}
          className="rounded-xl px-4 py-3 text-center text-xl font-black uppercase tracking-wide text-white"
          style={{ background: passKindColor(kind) }}
          data-pass={label}
        >
          {label}
        </p>
      ))}
      {(team || role) && (
        <div className={`grid gap-2 ${team && role ? "grid-cols-2" : "grid-cols-1"}`}>
          {team && (
            <div className={tile} style={teamStyle}>
              <p className="text-sm text-muted-foreground">{text("team")}</p>
              <p className="flex items-center gap-2 text-xl font-bold leading-tight">
                {color && <span className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden="true" />}
                <span className="min-w-0 break-words">{team}</span>
              </p>
            </div>
          )}
          {role && (
            <div className={tile}>
              <p className="text-sm text-muted-foreground">{text("danceRole")}</p>
              <p className="break-words text-xl font-bold leading-tight">{role}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
