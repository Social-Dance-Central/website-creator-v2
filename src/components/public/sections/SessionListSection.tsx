/**
 * @file SessionListSection.tsx
 * @description Festival app: an ordered list built from the page's schedule —
 * session boxes ("title / artists · time · place", or a custom line), faction
 * rows (emblem, faction name, artists, place) and heading lines. Composes pages
 * like the Bachata Beyond app's Battles & Challenges. Export-safe.
 */
import { factionColor } from "@/lib/public/festival-style";
import {
  sessionPlace,
  sessionTime,
  type PublicSchedule,
  type PublicScheduleSession,
  type PublicSessionListItem,
} from "@/lib/public/schedule";

interface SessionListSectionProps {
  schedule: PublicSchedule;
  items: PublicSessionListItem[];
}

type Block =
  | { kind: "heading"; id: string; text: string }
  | { kind: "session"; id: string; session: PublicScheduleSession; detail?: string }
  | { kind: "factions"; id: string; sessions: PublicScheduleSession[] };

/** Resolve entries against the schedule and group consecutive faction rows into one list. */
function toBlocks(items: PublicSessionListItem[], schedule: PublicSchedule): Block[] {
  const byId = new Map(schedule.sessions.map((s) => [s.id, s]));
  const blocks: Block[] = [];
  for (const item of items) {
    if (item.kind === "heading") {
      if (item.text) blocks.push({ kind: "heading", id: item.id, text: item.text });
      continue;
    }
    const session = item.sessionId ? byId.get(item.sessionId) : undefined;
    if (!session) continue;
    if (item.kind === "session") {
      blocks.push({ kind: "session", id: item.id, session, detail: item.detail });
      continue;
    }
    const last = blocks.at(-1);
    if (last?.kind === "factions") last.sessions.push(session);
    else blocks.push({ kind: "factions", id: item.id, sessions: [session] });
  }
  return blocks;
}

export default function SessionListSection({ schedule, items }: SessionListSectionProps) {
  const blocks = toBlocks(items, schedule);
  if (blocks.length === 0) {
    return <p className="text-muted-foreground">No sessions listed yet</p>;
  }
  const factionById = new Map(schedule.factions.map((f) => [f.id, f]));
  return (
    <div className="space-y-4">
      {blocks.map((block) => {
        if (block.kind === "heading") {
          return (
            <p key={block.id} className="text-sm font-semibold uppercase tracking-wider text-accent">
              {block.text}
            </p>
          );
        }
        if (block.kind === "session") {
          const { session } = block;
          return (
            <div key={block.id} className="rounded-2xl bg-muted p-4">
              <p className="font-semibold">{session.title}</p>
              <p className="text-sm text-muted-foreground">
                {block.detail ?? [session.artists, sessionTime(session), sessionPlace(session, schedule)].filter(Boolean).join(" · ")}
              </p>
            </div>
          );
        }
        return (
          <ul key={block.id} className="space-y-2">
            {block.sessions.map((session) => {
              const faction = session.factionId ? factionById.get(session.factionId) : undefined;
              const color = faction ? factionColor(faction) : "var(--border)";
              return (
                <li key={session.id} className="flex items-center gap-3 rounded-2xl border-2 bg-card p-3" style={{ borderColor: color }}>
                  {faction?.emblem && <img src={faction.emblem} alt="" className="h-14 w-auto shrink-0" />}
                  <div className="min-w-0">
                    <p
                      className="text-sm font-bold uppercase"
                      style={{ color: faction ? color : undefined, fontFamily: "var(--font-heading)" }}
                    >
                      {faction?.fullName ?? session.title}
                    </p>
                    {session.artists && <p className="text-sm text-foreground">{session.artists}</p>}
                    <p className="text-xs text-muted-foreground">{sessionPlace(session, schedule)}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        );
      })}
    </div>
  );
}
