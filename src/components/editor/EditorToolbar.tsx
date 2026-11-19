/**
 * @file EditorToolbar.tsx
 * @description Top toolbar for the editor — branding, page title + role badge,
 * undo/redo, sync-status indicator, presence, publish, fullscreen, logout.
 */

import { useState, type ComponentProps, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertTriangle,
  Check,
  CloudOff,
  Globe,
  Loader2,
  LogOut,
  Maximize2,
  Menu,
  Moon,
  MoreHorizontal,
  Redo2,
  Sun,
  Undo2,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { useUIStore, useAuthStore, useChromeThemeStore } from "@/store";
import { getSupabaseClient } from "@/lib/supabase/client";
import { forgetOrganizerSessions } from "@/lib/public/organizer-api";
import { PageSelector } from "./PageSelector";
import { PresenceStack } from "./PresenceStack";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { RoleBadge } from "@/components/editor/shared/RoleBadge";
import type { PageSummary } from "@/lib/supabase/queries";
import type {
  CollabConnection,
  CollabStatus,
  PresenceUser,
  SaveHealth,
} from "@/store/editor-store.shared";
import { syncStatusView } from "@/lib/editor/sync-status";
import { useEditorLocaleStore } from "@/store/editor-locale";
import { EDITOR_LOCALES, editorLocaleLanguage } from "@/i18n/config";

interface EditorToolbarProps {
  pageTitle: string;
  currentPageId: string | undefined;
  pages: PageSummary[];
  onSelectPage: (id: string) => void;
  onCreatePage: () => void;
  /**
   * Collab sync lifecycle: drives the passive sync indicator (the doc syncs
   * continuously; there is no Save button).
   */
  collabStatus: CollabStatus;
  /**
   * Server durability (C4e): `"error"` when the collab server's last
   * persist/projection to Supabase failed, turning the indicator into a "Not
   * saved — retrying" warning instead of "Synced". `undefined`/`"ok"` shows the
   * normal synced state.
   */
  saveHealth?: SaveHealth;
  /** Live socket state (C4f): a drop after first sync → "Offline — reconnecting". */
  connection?: CollabConnection;
  /** Unsynced local-edit count (C4f): >0 → transient "Saving…". */
  pendingChanges?: number;
  /** Presence (C4d): the OTHER collaborators currently on this page (self excluded). */
  presence?: PresenceUser[];
  isPublishing: boolean;
  canUndo: boolean;
  canRedo: boolean;
  historyCount: number;
  onUndo: () => void;
  onRedo: () => void;
  onPublish: () => void;
  /**
   * Below the desktop breakpoint the sidebar is a bottom sheet: when this is set,
   * the toolbar shows the button that opens/closes it (in place of the logo on
   * phones). Omitted on desktop, where the sidebar is always visible.
   */
  onToggleEditorPanel?: () => void;
  /** Whether that bottom sheet is open (drives the button's pressed state + label). */
  editorPanelOpen?: boolean;
}

async function handleLogout() {
  try {
    await getSupabaseClient().auth.signOut();
  } catch {
    // ignore — proceed to clear local state and redirect regardless
  }
  // The festival projects' organizer sessions (Notifications panel) live in this origin's
  // localStorage too: the next person at a shared computer must not inherit them.
  forgetOrganizerSessions();
  useAuthStore.getState().reset();
  window.location.href = "/sign-in";
}

/**
 * Icon button with an accessible label + a Tooltip carrying the keyboard shortcut.
 * Replaces the previous `title=` attributes (which screen readers don't reliably
 * announce and which can't show a shortcut alongside the name).
 */
function TipButton({
  label,
  shortcut,
  children,
  ...props
}: { label: string; shortcut?: string; children: ReactNode } & ComponentProps<
  typeof Button
>) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button aria-label={label} {...props} />}>
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom">
        {shortcut ? `${label} · ${shortcut}` : label}
      </TooltipContent>
    </Tooltip>
  );
}

export function EditorToolbar({
  pageTitle,
  currentPageId,
  pages,
  onSelectPage,
  onCreatePage,
  collabStatus,
  saveHealth,
  connection,
  pendingChanges,
  presence,
  isPublishing,
  canUndo,
  canRedo,
  historyCount,
  onUndo,
  onRedo,
  onPublish,
  onToggleEditorPanel,
  editorPanelOpen = false,
}: EditorToolbarProps) {
  const { t } = useTranslation("editor");
  const { toggleFullScreenPreview } = useUIStore();
  const { isAdmin } = useAuthStore();
  const chromeTheme = useChromeThemeStore((s) => s.chromeTheme);
  const toggleChromeTheme = useChromeThemeStore((s) => s.toggleChromeTheme);
  const isDarkChrome = chromeTheme === "dark";
  const locale = useEditorLocaleStore((s) => s.locale);
  const setLocale = useEditorLocaleStore((s) => s.setLocale);
  // Controlled so both the desktop Log out button and the phone overflow menu open it.
  const [logoutOpen, setLogoutOpen] = useState(false);
  // The doc syncs continuously, so a passive sync indicator stands in for a Save button.
  const sync = syncStatusView({ status: collabStatus, saveHealth, connection, pendingChanges });

  // Reflect the selected page's role; fall back to global admin/owner status
  // when no current page is resolved (e.g. during the initial load).
  const currentRole =
    pages.find((p) => p.id === currentPageId)?.userRole ?? (isAdmin ? "admin" : "owner");

  // Phones show the sync state as an icon only; a problem (offline, save failing)
  // also gets a full-width bar under the toolbar so it can't be missed.
  const syncProblem = sync.tone === "offline" || sync.tone === "error";

  return (
    <>
    <header className="relative border-t border-t-chrome-raise-highlight border-b border-chrome-line bg-chrome-surface px-3 sm:px-6 h-14 flex items-center justify-between gap-2 shrink-0">
      {/* Brand mark — 2px gradient hairline at the toolbar's top edge (§3.4B, 1/4).
          A position marker only; in dark it doubles as the raised-edge cue (§3.4E). */}
      <span aria-hidden className="chrome-mark absolute inset-x-0 top-0 h-0.5" />
      {/* Left: branding + title + status. flex-1 + min-w-0 so a long page title
          truncates to the space left of the actions instead of overflowing into
          them (the resize/overlap bug). */}
      <div className="flex flex-1 items-center gap-2 sm:gap-3 min-w-0 overflow-hidden">
        {onToggleEditorPanel && (
          <Button
            variant="outline"
            size="icon"
            onClick={onToggleEditorPanel}
            aria-expanded={editorPanelOpen}
            aria-label={editorPanelOpen ? t("Close editor panel") : t("Open editor panel")}
            className={cn("h-9 w-9 shrink-0", editorPanelOpen && "bg-chrome-accent-bg text-chrome-accent")}
          >
            <Menu className="h-5 w-5" />
          </Button>
        )}
        {/* With the panel button present, phones drop the logo + divider to keep
            room for the page title. */}
        <div className={cn("flex items-center gap-2 shrink-0", onToggleEditorPanel && "hidden sm:flex")}>
          <img
            src="/branding/sdc-symbol.png"
            alt="Social Dance Central"
            width={238}
            height={256}
            className="h-5 w-5 shrink-0"
          />
          {/* Brand name — never translate it (belt-and-suspenders with the
              notranslate shell); it is the product name, not UI copy. */}
          <span translate="no" className="font-heading font-bold tracking-tight text-chrome-ink hidden md:inline">
            Social Dance Central
          </span>
        </div>
        <div className={cn("h-6 w-px bg-chrome-line shrink-0", onToggleEditorPanel && "hidden sm:block")} />
        <div className="flex items-center gap-2 min-w-0">
          <PageSelector
            pages={pages}
            currentPageId={currentPageId}
            currentTitle={pageTitle}
            onSelectPage={onSelectPage}
            onCreatePage={onCreatePage}
            canCreatePage={isAdmin}
          />
          {/* Hidden on phones: the toolbar has no room for it next to the actions. */}
          <RoleBadge role={currentRole} isSelf className="hidden sm:inline-flex" />
        </div>
      </div>

      {/* Right: actions */}
      <TooltipProvider>
      <div className="flex items-center gap-1 sm:gap-2 shrink-0">
        {/* Undo */}
        <div className="flex items-center gap-1">
          <TipButton
            label={t("Undo")}
            shortcut="⌘Z"
            variant="ghost"
            size="sm"
            onClick={onUndo}
            disabled={!canUndo}
            className="h-9 px-2"
          >
            <Undo2 className="h-4 w-4" />
          </TipButton>
          {historyCount > 0 && (
            <Badge
              variant="secondary"
              className="hidden sm:inline-flex h-5 px-1.5 text-xs font-normal"
            >
              {historyCount}
            </Badge>
          )}
        </div>

        {/* Redo */}
        <TipButton
          label={t("Redo")}
          shortcut="⌘⇧Z"
          variant="ghost"
          size="sm"
          onClick={onRedo}
          disabled={!canRedo}
          className="h-9 px-2"
        >
          <Redo2 className="h-4 w-4" />
        </TipButton>

        <div className="hidden sm:block h-6 w-px bg-chrome-line shrink-0" />

        {/* Collaborator presence (C4d) — solo renders nothing. */}
        {presence && presence.length > 0 && (
          <>
            <PresenceStack users={presence} />
            <div className="hidden sm:block h-6 w-px bg-chrome-line shrink-0" />
          </>
        )}

        {/* Passive sync-status indicator. The doc syncs continuously; Publish is the
            one explicit action. The label stays in the live region at every width (visually
            hidden below sm, never display:none), so narrow editors still hear each change. */}
        <div
          role="status"
          aria-live="polite"
          aria-label={t("Sync status: {{label}}", { label: sync.label })}
          className="flex h-9 items-center gap-1.5 px-1 sm:px-3 text-sm text-chrome-ink-2"
        >
          {sync.tone === "syncing" ? (
            <Loader2 className="h-4 w-4 animate-spin text-chrome-ink-3" />
          ) : sync.tone === "offline" ? (
            <CloudOff className="h-4 w-4 text-chrome-danger" />
          ) : sync.tone === "error" ? (
            <AlertTriangle className="h-4 w-4 text-chrome-danger" />
          ) : (
            <Check className="h-4 w-4 text-chrome-confirm" />
          )}
          <span
            className={
              sync.tone === "error"
                ? "sr-only sm:not-sr-only text-chrome-danger"
                : "sr-only sm:not-sr-only"
            }
          >
            {sync.label}
          </span>
        </div>

        {/* Fullscreen preview */}
        <TipButton
          label={t("Full-screen preview")}
          shortcut="Esc"
          variant="secondary"
          size="sm"
          onClick={toggleFullScreenPreview}
          className="hidden sm:inline-flex h-9 px-3 border border-chrome-secondary-line"
        >
          <Maximize2 className="h-4 w-4" />
        </TipButton>

        {/* Publish */}
        <Button
          variant="default"
          size="sm"
          onClick={onPublish}
          disabled={isPublishing}
          aria-label={t("Publish changes")}
          className="h-9 px-2 sm:px-3"
        >
          {isPublishing ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Globe className="h-4 w-4" />
          )}
          <span className="ml-1 sm:ml-2 hidden md:inline">{t("Publish Changes")}</span>
        </Button>

        <div className="hidden sm:block h-6 w-px bg-chrome-line shrink-0" />

        {/* Editor UI language (chrome only, per-user, localStorage sdc-editor-locale).
            Distinct from the page-content language and the published-site language. */}
        <div className="hidden sm:contents">
          <LanguageSwitcher />
        </div>

        {/* Chrome light/dark toggle (§3.4D). Available to every editor user; the
            choice persists per user in localStorage (sdc-chrome-theme), light by
            default. Chrome-only — never affects the previewed/exported customer site. */}
        <TipButton
          label={isDarkChrome ? t("Switch to light mode") : t("Switch to dark mode")}
          variant="ghost"
          size="sm"
          onClick={toggleChromeTheme}
          className="hidden sm:inline-flex h-9 px-2"
        >
          {isDarkChrome ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </TipButton>

        {/* Logout */}
        {/* Phones: the secondary actions (preview, language, theme, log out) move into
            one overflow menu so the page title keeps room beside Undo/Redo/Publish. */}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                aria-label={t("More actions")}
                className="sm:hidden h-9 w-9 px-0"
              />
            }
          >
            <MoreHorizontal className="h-4 w-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-52">
            <DropdownMenuItem onClick={toggleFullScreenPreview} className="gap-2">
              <Maximize2 className="h-4 w-4" />
              {t("Full-screen preview")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={toggleChromeTheme} className="gap-2">
              {isDarkChrome ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              {isDarkChrome ? t("Switch to light mode") : t("Switch to dark mode")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t("Editor language")}</DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuRadioGroup value={locale} onValueChange={setLocale}>
              {EDITOR_LOCALES.map((code) => {
                const lang = editorLocaleLanguage(code);
                return (
                  <DropdownMenuRadioItem key={code} value={code}>
                    <span className="mr-2" aria-hidden>
                      {lang.flag}
                    </span>
                    {lang.nativeName}
                  </DropdownMenuRadioItem>
                );
              })}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => { setLogoutOpen(true); }}
              className="gap-2 text-chrome-danger"
            >
              <LogOut className="h-4 w-4" />
              {t("Log out")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Logout */}
        <AlertDialog open={logoutOpen} onOpenChange={setLogoutOpen}>
          <AlertDialogTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                aria-label={t("Log out")}
                className="hidden sm:inline-flex h-9 px-2 text-chrome-ink-3 hover:text-chrome-danger"
              />
            }
          >
            <LogOut className="h-4 w-4" />
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("Log out?")}</AlertDialogTitle>
              <AlertDialogDescription>
                {t("You'll need to sign in again to edit your site.")}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("Cancel")}</AlertDialogCancel>
              <AlertDialogAction onClick={() => { void handleLogout(); }}>
                {t("Log out")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      </TooltipProvider>
    </header>
    {syncProblem && (
      // Visual only: the toolbar's status region above already announces it.
      <div
        aria-hidden
        data-sync-problem-bar
        className={cn(
          "sm:hidden flex items-center gap-2 border-b px-3 py-1.5 text-sm font-medium",
          sync.tone === "error"
            ? "border-chrome-danger bg-chrome-danger-bg text-chrome-danger"
            : "border-chrome-warn bg-chrome-warn-bg text-chrome-ink-2",
        )}
      >
        {sync.tone === "error" ? (
          <AlertTriangle className="h-4 w-4 shrink-0" />
        ) : (
          <CloudOff className="h-4 w-4 shrink-0 text-chrome-danger" />
        )}
        <span className="truncate">{sync.label}</span>
      </div>
    )}
    </>
  );
}
