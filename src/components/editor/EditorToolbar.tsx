/**
 * @file EditorToolbar.tsx
 * @description Top toolbar for the editor — branding, page title + role badge,
 * undo/redo, backup indicator, save, publish, fullscreen, AI assistant, logout.
 */

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Globe,
  Loader2,
  LogOut,
  Maximize2,
  Redo2,
  Save,
  Sparkles,
  Undo2,
  Users,
} from "lucide-react";
import { useUIStore, useAuthStore } from "@/store";
import { getSupabaseClient } from "@/lib/supabase/client";
import { BackupIndicator } from "./BackupIndicator";
import { PageSelector } from "./PageSelector";
import { getRoleBadge } from "./pageRole";
import type { PageSummary } from "@/lib/supabase/queries";

interface EditorToolbarProps {
  pageTitle: string;
  currentPageId: string | undefined;
  pages: PageSummary[];
  onSelectPage: (id: string) => void;
  onCreatePage: () => void;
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
  canManageCollaborators?: boolean;
  onManageCollaborators?: () => void;
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

async function handleLogout() {
  try {
    await getSupabaseClient().auth.signOut();
  } catch {
    // ignore — proceed to clear local state and redirect regardless
  }
  useAuthStore.getState().reset();
  window.location.href = "/sign-in";
}

function openAIAssistant() {
  window.open("https://aihelper.socialdancecentral.com/", "_blank", "noopener,noreferrer");
}

export function EditorToolbar({
  pageTitle,
  currentPageId,
  pages,
  onSelectPage,
  onCreatePage,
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
  canManageCollaborators = false,
  onManageCollaborators,
}: EditorToolbarProps) {
  const { toggleFullScreenPreview } = useUIStore();
  const { isAdmin } = useAuthStore();
  const isSaving = saveStatus === "saving";

  // Reflect the selected page's role; fall back to global admin/owner status
  // when no current page is resolved (e.g. during the initial load).
  const currentRole =
    pages.find((p) => p.id === currentPageId)?.userRole ?? (isAdmin ? "admin" : "owner");
  const roleBadge = getRoleBadge(currentRole);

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
          <div className="flex items-center gap-2 min-w-0">
            <PageSelector
              pages={pages}
              currentPageId={currentPageId}
              currentTitle={pageTitle}
              onSelectPage={onSelectPage}
              onCreatePage={onCreatePage}
              hasUnsavedChanges={saveStatus === "dirty"}
            />
            <Badge variant={roleBadge.variant} className="shrink-0 uppercase">
              {roleBadge.label}
            </Badge>
          </div>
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

        {/* Backup status */}
        <BackupIndicator lastBackupTime={lastBackupTime} className="hidden md:flex" />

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
          <span className="ml-1 sm:ml-2 hidden md:inline">Publish Changes</span>
        </Button>

        <div className="hidden sm:block h-6 w-px bg-border shrink-0" />

        {/* Manage collaborators (owner only) */}
        {canManageCollaborators && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onManageCollaborators?.()}
            title="Manage collaborators"
            aria-label="Manage collaborators"
            className="h-8 sm:h-9 px-2"
          >
            <Users className="h-4 w-4" />
          </Button>
        )}

        {/* AI Assistant */}
        <Button
          variant="ghost"
          size="sm"
          onClick={openAIAssistant}
          title="AI Assistant"
          className="h-8 sm:h-9 px-2"
        >
          <Sparkles className="h-4 w-4" />
          <span className="ml-1 hidden lg:inline">AI</span>
        </Button>

        {/* Logout */}
        <AlertDialog>
          <AlertDialogTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                title="Log out"
                className="h-8 sm:h-9 px-2 text-muted-foreground hover:text-destructive"
              />
            }
          >
            <LogOut className="h-4 w-4" />
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Log out?</AlertDialogTitle>
              <AlertDialogDescription>
                You&apos;ll need to sign in again to edit your site.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={() => { void handleLogout(); }}>
                Log out
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </header>
  );
}
