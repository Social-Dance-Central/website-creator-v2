/**
 * @file SessionListEditor.tsx
 * @description Sections-tab body for a Session list section: an ordered list of
 * entries — a schedule session shown as a box or as a team row, or a heading
 * line. Sessions are picked from the page's schedule (`schedule` prop).
 */
import { useTranslation } from "react-i18next";
import { Heading, ListChecks, Shield } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { InlineTitleInput } from "@/components/editor/shared/InlineTitleInput";
import {
  sessionDayLabel,
  sessionsForDay,
  sessionTime,
  type PublicSchedule,
  type PublicScheduleSession,
} from "@/lib/public/schedule";
import type { SessionListItem } from "@/types";
import { PanelNote } from "@/components/editor/shared/PanelNote";

type Kind = SessionListItem["kind"];

interface SessionListEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
  schedule?: PublicSchedule;
}

function readEntries(content: Record<string, unknown>): SessionListItem[] {
  return Array.isArray(content.entries)
    ? (content.entries.filter((e) => typeof e === "object" && e !== null) as SessionListItem[])
    : [];
}

/** "Sat 16:15-17:00 · Session title" for the session picker. */
function sessionOptionLabel(session: PublicScheduleSession, schedule: PublicSchedule): string {
  const when = [sessionDayLabel(session, schedule).slice(0, 3), sessionTime(session)].filter(Boolean).join(" ");
  return [when, session.title || session.artists].filter(Boolean).join(" · ");
}

const KIND_ICONS = { session: <ListChecks />, team: <Shield />, heading: <Heading /> } as const;

export default function SessionListEditor({ content, onContentChange, schedule }: SessionListEditorProps) {
  const { t } = useTranslation("editor");
  const entries = readEntries(content);
  // Day by day in the app's display order (start time, untimed sessions kept after the one before).
  const sessions = schedule ? schedule.days.flatMap((d) => sessionsForDay(schedule.sessions, d.id)) : [];

  const save = (next: SessionListItem[]) => { onContentChange({ entries: next }); };
  const patch = (index: number, update: Partial<SessionListItem>) => {
    save(entries.map((e, i) => (i === index ? { ...e, ...update } : e)));
  };
  const reorder = (from: number, to: number) => {
    const next = [...entries];
    const [moved] = next.splice(from, 1);
    if (moved) next.splice(to, 0, moved);
    save(next);
  };
  const kindLabel = (kind: Kind) =>
    kind === "session" ? t("Session box") : kind === "team" ? t("Team row") : t("Heading");

  if (!schedule || schedule.days.length === 0) {
    return (
      <PanelNote>
        {t("Add a Schedule section to this site first; this list picks sessions from it.")}
      </PanelNote>
    );
  }

  return (
    <ChromeItemList
      items={entries}
      getKey={(e, i) => e.id ?? String(i)}
      onReorder={reorder}
      onAdd={() => { save([...entries, { id: crypto.randomUUID(), kind: "session", sessionId: "" }]); }}
      addLabel={t("Add entry")}
      emptyLabel={t("No entries yet")}
      renderItem={(entry, index) => {
        const session = sessions.find((s) => s.id === entry.sessionId);
        return {
          icon: KIND_ICONS[entry.kind],
          label: entry.kind === "heading" ? entry.text || kindLabel(entry.kind) : session?.title || kindLabel(entry.kind),
          onDelete: () => { save(entries.filter((_, i) => i !== index)); },
          name:
            entry.kind === "heading" ? (
              <InlineTitleInput
                value={entry.text ?? ""}
                onChange={(e) => { patch(index, { text: e.target.value }); }}
                placeholder={t("Heading text")}
                aria-label={t("Entry {{n}} heading", { n: index + 1 })}
              />
            ) : (
              <Select
                value={session ? session.id : ""}
                onValueChange={(v) => { patch(index, { sessionId: v ?? "" }); }}
              >
                <SelectTrigger className="h-8 w-full min-w-0" aria-label={t("Entry {{n}} session", { n: index + 1 })}>
                  <SelectValue>
                    {() => (session ? sessionOptionLabel(session, schedule) : t("Pick a session"))}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {sessions.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{sessionOptionLabel(s, schedule)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ),
          control: (
            <div className="space-y-2">
              <ChromeSegmented<Kind>
                ariaLabel={t("Entry {{n}} type", { n: index + 1 })}
                value={entry.kind}
                onChange={(kind) => { patch(index, { kind }); }}
                options={(["session", "team", "heading"] as const).map((k) => ({ value: k, label: kindLabel(k) }))}
              />
              {entry.kind === "session" && (
                <FieldRow label={t("Second line (optional)")} help={t("Replaces “artists · time · place”.")}>
                  <Input
                    value={entry.detail ?? ""}
                    onChange={(e) => { patch(index, { detail: e.target.value }); }}
                    placeholder={t("Custom text")}
                  />
                </FieldRow>
              )}
            </div>
          ),
        };
      }}
    />
  );
}
