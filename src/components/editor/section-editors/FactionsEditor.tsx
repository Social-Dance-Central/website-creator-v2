/**
 * @file FactionsEditor.tsx
 * @description Sections-tab body for a Factions section. The factions themselves
 * (names, colours, emblems, artwork) are edited in the Schedule tab; this only
 * toggles whether each card lists the faction's sessions.
 */
import { useTranslation } from "react-i18next";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { useUIStore } from "@/store/ui-store";

interface FactionsEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function FactionsEditor({ content, onContentChange }: FactionsEditorProps) {
  const { t } = useTranslation("editor");
  return (
    <div className="space-y-3">
      <ChromeSwitchRow
        label={t("List each faction's sessions")}
        checked={content.show_sessions !== false}
        onChange={(on) => { onContentChange({ show_sessions: on }); }}
      />
      <p className="text-[11.5px] text-chrome-ink-3">
        {t("Factions (names, colours, emblems and artwork) are edited in the Schedule tab.")}
      </p>
      <Button size="sm" variant="secondary" onClick={() => { useUIStore.getState().setActiveTab("schedule"); }}>
        <CalendarDays className="mr-1 h-4 w-4" />
        {t("Open Schedule tab")}
      </Button>
    </div>
  );
}
