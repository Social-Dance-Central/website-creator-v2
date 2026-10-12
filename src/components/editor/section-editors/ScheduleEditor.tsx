/**
 * @file ScheduleEditor.tsx
 * @description Sections-tab body for a Schedule section. The schedule itself
 * (days, rooms, categories, sessions) is edited in the dedicated Schedule tab, so
 * this shows what it holds and links there.
 */
import { useTranslation } from "react-i18next";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { readScheduleContent } from "@/lib/editor/schedule-editing";
import { useUIStore } from "@/store/ui-store";

interface ScheduleEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function ScheduleEditor({ content }: ScheduleEditorProps) {
  const { t } = useTranslation("editor");
  const { days, rooms, sessions } = readScheduleContent(content);
  return (
    <div className="space-y-2">
      <p className="text-[12px] text-chrome-ink-2">
        {t("{{days}} days · {{rooms}} rooms · {{sessions}} sessions", {
          days: days.length,
          rooms: rooms.length,
          sessions: sessions.length,
        })}
      </p>
      <p className="text-[11.5px] text-chrome-ink-3">
        {t("Days, rooms, categories and sessions are edited in the Schedule tab.")}
      </p>
      <Button size="sm" variant="secondary" onClick={() => { useUIStore.getState().setActiveTab("schedule"); }}>
        <CalendarDays className="mr-1 h-4 w-4" />
        {t("Open Schedule tab")}
      </Button>
    </div>
  );
}
