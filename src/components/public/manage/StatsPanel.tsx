/**
 * @file StatsPanel.tsx
 * @description The admin "Stats" tab on `/manage`: a read-only overview of the roster —
 * passes by category (participants, artists, quest dancers), the dance-role split, and how
 * many people linked the app, checked in or made their profile public. Everything is counted
 * on the phone from the attendees and tickets already loaded (see computeManageStats), so it
 * needs no extra request. Below them: live poll tallies, survey reports (SurveyResults) and the
 * anonymous free-text answers, each fetched from the festival backend. Export-safe.
 */
import { useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Attendee, OrganizerApi, PollTally, PollTextAnswers, SurveyReport } from "@/lib/public/organizer-api";
import { findTeam } from "@/components/public/account/account-ui";
import { computeManageStats, selectChevron, useManageText, type HouseFilter, type ManageText, type TicketsByAttendee } from "./manage-ui";
import { ManageTeamsContext } from "./PersonPass";
import { SurveyResults } from "./SurveyResults";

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

const HOUSE_FILTERS: { key: HouseFilter; label: (t: ManageText) => string }[] = [
  { key: "all", label: (t) => t("statsAll") },
  { key: "artist", label: (t) => t("statsArtists") },
  { key: "quest", label: (t) => t("statsQuestDancers") },
  { key: "staff", label: (t) => t("statsStaff") },
  { key: "participant", label: (t) => t("statsParticipants") },
];

/** Turn a stored slug ("name-the-wise-one", "rooney-raccooney") into a readable label. */
function prettifySlug(slug: string): string {
  return slug.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim() || slug;
}

interface PollGroup {
  pollId: string;
  options: PollTally[];
}

export function StatsPanel({
  attendees,
  tickets,
  api,
}: {
  attendees: readonly Attendee[] | null;
  tickets: TicketsByAttendee;
  api?: OrganizerApi | null;
}) {
  const text = useManageText();
  const teams = useContext(ManageTeamsContext);
  const stats = useMemo(() => computeManageStats(attendees ?? [], tickets), [attendees, tickets]);
  const of = text("statsOf", { total: stats.total });
  const [houseFilter, setHouseFilter] = useState<HouseFilter>("all");
  const split = stats.housesByCategory[houseFilter];

  // Live poll tallies, refreshed every 10s (like the rest of /manage) and on focus.
  const [tallies, setTallies] = useState<PollTally[]>([]);
  useEffect(() => {
    if (!api || typeof api.pollResults !== "function") return;
    let live = true;
    const load = () => { api.pollResults().then((r) => { if (live) setTallies(r); }, () => { /* ignore a transient read */ }); };
    load();
    const timer = setInterval(load, 10_000);
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { live = false; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [api]);

  // Anonymous free-text answers (schema 37), refreshed like the tallies.
  const [textAnswers, setTextAnswers] = useState<PollTextAnswers[]>([]);
  useEffect(() => {
    if (!api || typeof api.pollTextAnswers !== "function") return;
    let live = true;
    const load = () => { api.pollTextAnswers().then((r) => { if (live) setTextAnswers(r); }, () => { /* ignore a transient read */ }); };
    load();
    const timer = setInterval(load, 10_000);
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { live = false; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [api]);
  // Survey reports (schema 39): every answer is downloaded, so refresh less often (30s).
  const [surveys, setSurveys] = useState<SurveyReport[]>([]);
  useEffect(() => {
    if (!api || typeof api.surveyReport !== "function") return;
    let live = true;
    const load = () => { api.surveyReport().then((r) => { if (live) setSurveys(r); }, () => { /* ignore a transient read */ }); };
    load();
    const timer = setInterval(load, 30_000);
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { live = false; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [api]);

  // A free-text question's single "text" bucket in the tallies would just repeat the count.
  const textPollIds = useMemo(() => new Set(textAnswers.map((t) => t.pollId)), [textAnswers]);

  const polls = useMemo<PollGroup[]>(() => {
    const byPoll = new Map<string, PollTally[]>();
    for (const t of tallies) {
      if (textPollIds.has(t.pollId)) continue;
      const list = byPoll.get(t.pollId) ?? [];
      list.push(t);
      byPoll.set(t.pollId, list);
    }
    return [...byPoll.entries()].map(([pollId, options]) => ({
      pollId,
      options: [...options].sort((a, b) => b.votes - a.votes || a.optionId.localeCompare(b.optionId)),
    }));
  }, [tallies, textPollIds]);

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
        {stats.categories.staff > 0 && <StatRow label={text("statsStaff")} value={stats.categories.staff} />}
        {stats.categories.none > 0 && <StatRow label={text("statsNoTicket")} value={stats.categories.none} />}
      </StatCard>

      {stats.passKinds.length > 0 && (
        <StatCard title={text("statsPassKinds")}>
          {stats.passKinds.map((k) => (
            <StatRow key={k.name} label={k.name} value={k.count} />
          ))}
        </StatCard>
      )}

      <section className="rounded-2xl border border-border bg-card p-4 text-card-foreground">
        <div className="mb-1 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{text("statsHouses")}</h3>
          <select
            value={houseFilter}
            onChange={(e) => { setHouseFilter(e.target.value as HouseFilter); }}
            aria-label={text("statsHousesFilter")}
            className={`rounded-lg border border-border bg-card py-1 pl-2 pr-7 text-sm text-card-foreground outline-none focus:ring-2 focus:ring-primary bg-[right_0.4rem_center] bg-[length:0.7rem] ${selectChevron}`}
          >
            {HOUSE_FILTERS.map((f) => (
              <option key={f.key} value={f.key}>{f.label(text)}</option>
            ))}
          </select>
        </div>
        <div className="divide-y divide-border">
          {split.houses.map((h) => (
            <StatRow key={h.name} label={h.name} value={h.count} color={findTeam(teams, h.name)?.color} />
          ))}
          {split.noHouse > 0 && <StatRow label={text("statsNoHouse")} value={split.noHouse} />}
          {split.houses.length === 0 && split.noHouse === 0 && (
            <p className="py-2 text-base text-muted-foreground">{text("statsNobodyHere")}</p>
          )}
        </div>
      </section>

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
        <StatRow label={text("statsNoEmail")} value={stats.noEmail} of={of} />
      </StatCard>

      {polls.length > 0 && (
        <div className="flex flex-col gap-4" data-testid="poll-results">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{text("statsPollResults")}</h2>
          {polls.map((p) => (
            <StatCard key={p.pollId} title={prettifySlug(p.pollId)}>
              {p.options.map((o) => (
                <StatRow key={o.optionId} label={prettifySlug(o.optionId)} value={o.votes} />
              ))}
            </StatCard>
          ))}
        </div>
      )}

      <SurveyResults reports={surveys} />

      {textAnswers.length > 0 && (
        <div className="flex flex-col gap-4" data-testid="poll-text-answers">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{text("statsTextAnswers")}</h2>
          <p className="text-sm text-muted-foreground">{text("statsTextAnswersNote")}</p>
          {textAnswers.map((q) => (
            <StatCard key={q.pollId} title={`${prettifySlug(q.pollId)} · ${String(q.answers.length)}`}>
              <ul className="flex flex-col divide-y divide-border">
                {q.answers.map((answer, i) => (
                  <li key={i} className="whitespace-pre-wrap break-words py-2 text-base text-card-foreground">{answer}</li>
                ))}
              </ul>
            </StatCard>
          ))}
        </div>
      )}
    </div>
  );
}
