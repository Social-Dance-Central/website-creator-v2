/**
 * @file TeamsEditor.tsx
 * @description Sections-tab body for a Teams section. The teams themselves
 * (names, colours, emblems, artwork) are edited in the Schedule tab; this only
 * toggles whether each card lists the team's sessions.
 */
import { useTranslation } from "react-i18next";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { useUIStore } from "@/store/ui-store";
import { PanelNote } from "@/components/editor/shared/PanelNote";

interface TeamsEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function TeamsEditor({ content, onContentChange }: TeamsEditorProps) {
  const { t } = useTranslation("editor");
  return (
    <div className="space-y-3">
      <ChromeSwitchRow
        label={t("List each team's sessions")}
        checked={content.show_sessions !== false}
        onChange={(on) => { onContentChange({ show_sessions: on }); }}
      />
      <PanelNote>
        {t("Teams (names, colours, emblems and artwork) are edited in the Schedule tab.")}
      </PanelNote>
      <Button size="sm" variant="secondary" onClick={() => { useUIStore.getState().setActiveTab("schedule"); }}>
        <CalendarDays className="mr-1 h-4 w-4" />
        {t("Open Schedule tab")}
      </Button>
    </div>
  );
}
