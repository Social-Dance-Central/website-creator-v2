/**
 * @file EditorToolbar.tsx
 * @description Top toolbar for the editor — page title, undo/redo, save,
 * publish, fullscreen toggle, and backup indicator.
 */

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Globe,
  Loader2,
  Maximize2,
  Redo2,
  Save,
  Undo2,
} from "lucide-react";
import { useUIStore } from "@/store";

interface EditorToolbarProps {
  pageTitle: string;
  saveStatus: "clean" | "dirty" | "saving" | "error";
  lastSavedAt: Date | null;
  lastBackupTime: Date | null;
  isPublishing: boolean;
  canUndo: boolean;
  canRedo: boolean;
  historyCount: number;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => void;
  onPublish: () => void;
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function EditorToolbar({
  pageTitle,
  saveStatus,
  lastSavedAt,
  lastBackupTime,
  isPublishing,
  canUndo,
  canRedo,
  historyCount,
  onUndo,
  onRedo,
  onSave,
  onPublish,
}: EditorToolbarProps) {
  const { toggleFullScreenPreview } = useUIStore();
  const isSaving = saveStatus === "saving";

  return (
    <header className="border-b bg-card px-3 sm:px-6 py-3 flex items-center justify-between gap-2 shrink-0">
      {/* Left: branding + title + status */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <img
            src="/branding/sdc-symbol.png"
            alt="Social Dance Central"
            className="h-5 w-5 shrink-0"
          />
          <span className="font-heading font-bold tracking-tight text-foreground hidden md:inline">
            Social Dance Central
          </span>
        </div>
        <div className="h-6 w-px bg-border shrink-0" />
        <div className="min-w-0">
          <p
            className="font-semibold truncate text-sm leading-tight"
            title={pageTitle}
          >
            {pageTitle || "Untitled"}
          </p>
          {saveStatus === "dirty" && (
            <p className="text-xs text-muted-foreground leading-tight">
              Unsaved changes
            </p>
          )}
          {saveStatus === "clean" && lastSavedAt && (
            <p className="text-xs text-muted-foreground leading-tight">
              Saved {formatTime(lastSavedAt)}
            </p>
          )}
          {saveStatus === "error" && (
            <p className="text-xs text-destructive leading-tight">
              Save failed
            </p>
          )}
        </div>
      </div>

      {/* Right: actions */}
      <div className="flex items-center gap-1 sm:gap-2 shrink-0">
        {/* Undo */}
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="h-8 sm:h-9 px-2"
          >
            <Undo2 className="h-4 w-4" />
          </Button>
          {historyCount > 0 && (
            <Badge
              variant="secondary"
              className="h-5 px-1.5 text-xs font-normal"
            >
              {historyCount}
            </Badge>
          )}
        </div>

        {/* Redo */}
        <Button
          variant="ghost"
          size="sm"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl+Shift+Z)"
          className="h-8 sm:h-9 px-2"
        >
          <Redo2 className="h-4 w-4" />
        </Button>

        <div className="hidden sm:block h-6 w-px bg-border shrink-0" />

        {/* Backup time indicator */}
        {lastBackupTime && (
          <span className="hidden md:inline text-xs text-muted-foreground">
            Backup {formatTime(lastBackupTime)}
          </span>
        )}

        <div className="hidden md:block h-6 w-px bg-border shrink-0" />

        {/* Save */}
        <Button
          variant="outline"
          size="sm"
          onClick={onSave}
          disabled={isSaving}
          className="h-8 sm:h-9 px-2 sm:px-3"
        >
          {isSaving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          <span className="ml-1 sm:ml-2 hidden sm:inline">Save</span>
        </Button>

        {/* Fullscreen preview */}
        <Button
          variant="outline"
          size="sm"
          onClick={toggleFullScreenPreview}
          className="h-8 sm:h-9 px-2 sm:px-3"
          title="Full-screen preview (Esc to exit)"
        >
          <Maximize2 className="h-4 w-4" />
        </Button>

        {/* Publish */}
        <Button
          variant="default"
          size="sm"
          onClick={onPublish}
          disabled={isSaving || isPublishing}
          className="h-8 sm:h-9 px-2 sm:px-3"
        >
          {isPublishing ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Globe className="h-4 w-4" />
          )}
          <span className="ml-1 sm:ml-2 hidden md:inline">Publish</span>
        </Button>
      </div>
    </header>
  );
}
