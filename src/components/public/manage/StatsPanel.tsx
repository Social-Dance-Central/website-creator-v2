/**
 * @file StatsPanel.tsx
 * @description The admin "Stats" tab on `/manage`: a read-only overview of the roster —
 * passes by category (participants, artists, quest dancers), the dance-role split, and how
 * many people linked the app, checked in or made their profile public. Everything is counted
 * on the phone from the attendees and tickets already loaded (see computeManageStats), so it
 * needs no extra request. Export-safe.
 */
import { useContext, useMemo, type ReactNode } from "react";
import type { Attendee } from "@/lib/public/organizer-api";
import { findTeam } from "@/components/public/account/account-ui";
import { computeManageStats, useManageText, type TicketsByAttendee } from "./manage-ui";
import { ManageTeamsContext } from "./PersonPass";

function StatRow({ label, value, of, color }: { label: string; value: number; of?: string; color?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <span className="flex min-w-0 items-center gap-2 text-base text-card-foreground">
        {color && <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: color }} aria-hidden="true" />}
        <span className="truncate">{label}</span>
      </span>
      <span className="shrink-0 text-base font-semibold tabular-nums">
        {value}
        {of && <span className="ml-1 text-sm font-normal text-muted-foreground">{of}</span>}
      </span>
    </div>
  );
}

function StatCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4 text-card-foreground">
      <h3 className="mb-1 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
      <div className="divide-y divide-border">{children}</div>
    </section>
  );
}

export function StatsPanel({ attendees, tickets }: { attendees: readonly Attendee[] | null; tickets: TicketsByAttendee }) {
  const text = useManageText();
  const teams = useContext(ManageTeamsContext);
  const stats = useMemo(() => computeManageStats(attendees ?? [], tickets), [attendees, tickets]);
  const of = text("statsOf", { total: stats.total });

  return (
    <div className="flex flex-col gap-4" data-testid="stats-panel">
      <div className="rounded-2xl border border-border bg-primary/10 p-4">
        <p className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{text("statsTotalPeople")}</p>
        <p className="text-3xl font-bold tabular-nums">{stats.total}</p>
      </div>

      <StatCard title={text("statsPasses")}>
        <StatRow label={text("statsParticipants")} value={stats.categories.participant} />
        <StatRow label={text("statsArtists")} value={stats.categories.artist} />
        <StatRow label={text("statsQuestDancers")} value={stats.categories.quest} />
        {stats.categories.none > 0 && <StatRow label={text("statsNoTicket")} value={stats.categories.none} />}
      </StatCard>

      {stats.passKinds.length > 0 && (
        <StatCard title={text("statsPassKinds")}>
          {stats.passKinds.map((k) => (
            <StatRow key={k.name} label={k.name} value={k.count} />
          ))}
        </StatCard>
      )}

      {(stats.houses.length > 0 || stats.noHouse > 0) && (
        <StatCard title={text("statsHouses")}>
          {stats.houses.map((h) => (
            <StatRow key={h.name} label={h.name} value={h.count} color={findTeam(teams, h.name)?.color} />
          ))}
          {stats.noHouse > 0 && <StatRow label={text("statsNoHouse")} value={stats.noHouse} />}
        </StatCard>
      )}

      <StatCard title={text("statsRoles")}>
        <StatRow label={text("statsRoleRotation")} value={stats.roles.rotation} />
        <StatRow label={text("statsRoleLeader")} value={stats.roles.leader} />
        <StatRow label={text("statsRoleFollower")} value={stats.roles.follower} />
        {stats.roles.other > 0 && <StatRow label={text("statsRoleOther")} value={stats.roles.other} />}
        {stats.roles.unset > 0 && <StatRow label={text("statsRoleUnset")} value={stats.roles.unset} />}
      </StatCard>

      <StatCard title={text("statsApp")}>
        <StatRow label={text("statsLinked")} value={stats.linked} of={of} />
        <StatRow label={text("statsCheckedIn")} value={stats.checkedIn} of={of} />
        <StatRow label={text("statsProfilePublic")} value={stats.profilePublic} of={of} />
      </StatCard>
    </div>
  );
}
