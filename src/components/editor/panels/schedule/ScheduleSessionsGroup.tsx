/**
 * @file ScheduleSessionsGroup.tsx
 * @description Body of the Schedule tab's Sessions group: the day switcher, the
 * selected day's sessions in the order the app shows them (each row opens the
 * session detail) and "Add session". The selected day lives in `SchedulePanel`
 * (so it survives opening a session's detail view). Editor-only.
 */
import { Clock, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { ObjectRow } from "@/components/editor/shared/ObjectRow";
import { sessionsForDay, type PublicSchedule } from "@/lib/public/schedule";
import { newSession, sessionRowMeta, type ScheduleContent } from "@/lib/editor/schedule-editing";
import type { ScheduleSession } from "@/types";
import type { ScheduleUpdate } from "./use-schedule-list";
import { PanelNote } from "@/components/editor/shared/PanelNote";

interface SessionsGroupBodyProps {
  content: ScheduleContent;
  /** What sessions see of the teams (none while Teams & scores is off). */
  sessionContent: ScheduleContent;
  schedule: PublicSchedule;
  dayId: string | null;
  onDayChange: (id: string) => void;
  update: ScheduleUpdate;
  onEditSession: (id: string | null) => void;
}

export function SessionsGroupBody({ content, sessionContent, schedule, dayId, onDayChange, update, onEditSession }: SessionsGroupBodyProps) {
  const { t } = useTranslation("editor");
  const activeDay = content.days.find((d) => d.id === dayId) ?? content.days[0];
  const orderedDaySessions: ScheduleSession[] = activeDay?.id
    ? sessionsForDay(schedule.sessions, activeDay.id).flatMap((s) => {
        const match = content.sessions.find((raw) => raw.id === s.id);
        return match ? [match] : [];
      })
    : [];

  const addSession = () => {
    if (!activeDay?.id) return;
    const session = newSession(content, activeDay.id);
    update({ sessions: [...content.sessions, session] });
    onEditSession(session.id ?? null);
  };

  if (content.days.length === 0) {
    return <PanelNote>{t("Add a day first, then its sessions.")}</PanelNote>;
  }
  return (
    <div className="flex flex-col gap-2">
      {content.days.length > 1 && (
        <ChromeSegmented
          ariaLabel={t("Day")}
          value={activeDay?.id ?? ""}
          onChange={onDayChange}
          options={content.days.map((d) => ({ value: d.id ?? "", label: d.label || t("Untitled day") }))}
        />
      )}
      {orderedDaySessions.length === 0 ? (
        <PanelNote className="py-2">{t("No sessions on this day yet.")}</PanelNote>
      ) : (
        <div className="flex flex-col gap-0.5">
          {orderedDaySessions.map((session) => (
            <ObjectRow
              key={session.id}
              icon={Clock}
              hideGrip
              title={(session.noArtist ? [session.title, session.subtitle] : [session.artists, session.title]).filter(Boolean).join(" · ") || t("Untitled session")}
              meta={sessionRowMeta(session, sessionContent, schedule.allRoomsLabel)}
              onSelect={() => { onEditSession(session.id ?? null); }}
            />
          ))}
        </div>
      )}
      <Button size="sm" variant="secondary" className="self-start" onClick={addSession}>
        <Plus className="mr-1 h-4 w-4" />
        {t("Add session")}
      </Button>
    </div>
  );
}
