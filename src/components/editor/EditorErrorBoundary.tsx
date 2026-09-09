/**
 * @file EditorErrorBoundary.tsx
 * @description Recoverable React error boundary for the editor shell — the space
 * OUTSIDE the sidebar panels (which have their own {@link PanelErrorBoundary}).
 * A render throw here would otherwise white-screen the whole editor with no way
 * back. Two presentations:
 *  - `variant="screen"` (default): full-screen recovery card. Mounted around
 *    `<EditorLayout>` in Edit.tsx — the widest catch point. The Zustand store
 *    lives ABOVE this boundary (Edit.tsx `storeApiRef`), so "Try again" (a soft
 *    reset) re-mounts the editor with unsaved edits intact. It renders its own
 *    `data-editor` scope so chrome tokens + dark mode apply even though it sits
 *    outside EditorLayout's `data-editor` div.
 *  - `variant="region"`: inline card that fills its container. Mounted around the
 *    LivePreview canvas (the highest-risk region — it renders arbitrary user
 *    section data) so a preview crash leaves the toolbar + sidebar usable.
 */

import React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { reportError } from "@/lib/report-error";
import { getLatestBackup, isBackupNewer, saveBackup } from "@/lib/backup";
import { useChromeThemeStore } from "@/store/chrome-theme";
import type { EditorStoreApi } from "@/store/editor-store";
import type { Page } from "@/types";

interface BackupRecoverySession {
  initialPage: Page | null;
  resolved: boolean;
}

// Nested preview boundaries share the shell's startup recovery decision, even
// when a preview mounts later (for example, when entering fullscreen).
const BackupRecoveryContext = React.createContext<BackupRecoverySession | null>(null);

interface EditorErrorBoundaryProps {
  /** Startup recovery stays pending across retries until checked or dismissed. */
  children: React.ReactNode | ((skipBackupRecovery: boolean, onBackupRecoveryResolved: () => void) => React.ReactNode);
  /** Survives a shell crash, allowing reload to back up the latest edits. */
  storeApi: EditorStoreApi;
  /** `"screen"` = full-screen card (default); `"region"` = inline card. */
  variant?: "screen" | "region";
  /** Region name surfaced in the message + telemetry (e.g. "preview"). */
  label?: string;
}

interface EditorErrorBoundaryState {
  error: Error | null;
  backupFailed: boolean;
}

export class EditorErrorBoundary extends React.Component<
  EditorErrorBoundaryProps,
  EditorErrorBoundaryState
> {
  static contextType = BackupRecoveryContext;
  declare context: React.ContextType<typeof BackupRecoveryContext>;

  state: EditorErrorBoundaryState = { error: null, backupFailed: false };
  private ownRecoverySession: BackupRecoverySession = {
    initialPage: this.props.storeApi.getState().page,
    resolved: false,
  };

  private get recoverySession(): BackupRecoverySession {
    return this.context ?? this.ownRecoverySession;
  }

  private handleBackupRecoveryResolved = (): void => {
    this.recoverySession.resolved = true;
  };

  static getDerivedStateFromError(error: Error): Partial<EditorErrorBoundaryState> {
    return { error, backupFailed: false };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    reportError(error, {
      boundary: this.props.label ?? "editor",
      componentStack: info.componentStack,
    });
  }

  private handleRetry = (): void => {
    // Clear the error so children re-mount. For the editor-wide boundary the
    // store lives above this component, so a successful retry restores unsaved
    // edits; for the preview region it re-renders the canvas.
    this.setState({ error: null, backupFailed: false });
  };

  private handleReload = (): void => {
    const { page } = this.props.storeApi.getState();
    // A shell crash cancels useAutoBackup's pending write. Read the surviving
    // store now, including any edits made while a preview fallback was open.
    // setPage can mark an initial migration dirty without any user edits. Keep
    // its previous-session recovery candidate until startup recovery is resolved.
    const session = this.recoverySession;
    const pendingBackup = page && !session.resolved && page === session.initialPage
      ? getLatestBackup(page.id)
      : null;
    const preserveBackup = pendingBackup && isBackupNewer(pendingBackup, page?.updated_at ?? null);
    // Undo/redo only restores page, so saveStatus can remain clean despite
    // unsaved changes. Snapshot regardless of status before leaving this tab.
    if (page && !preserveBackup && !saveBackup(page.id, page)) {
      this.setState({ backupFailed: true });
      return;
    }
    window.location.reload();
  };

  render(): React.ReactNode {
    if (this.state.error) {
      return (
        <EditorErrorFallback
          variant={this.props.variant ?? "screen"}
          label={this.props.label}
          error={this.state.error}
          onRetry={this.handleRetry}
          onReload={this.handleReload}
          backupFailed={this.state.backupFailed}
        />
      );
    }
    return (
      <BackupRecoveryContext.Provider value={this.recoverySession}>
        {typeof this.props.children === "function"
          ? this.props.children(this.recoverySession.resolved, this.handleBackupRecoveryResolved)
          : this.props.children}
      </BackupRecoveryContext.Provider>
    );
  }
}

interface EditorErrorFallbackProps {
  variant: "screen" | "region";
  label?: string;
  error: Error;
  onRetry: () => void;
  onReload: () => void;
  backupFailed: boolean;
}

/**
 * Functional fallback so it can read the chrome theme store and use chrome
 * tokens (a class component cannot use hooks). Reload is the hard fallback:
 * the boundary backs up unsaved edits before reloading, then the recovery
 * dialog offers that snapshot on load. Failed backups keep this tab open.
 */
function EditorErrorFallback({
  variant,
  label,
  error,
  onRetry,
  onReload,
  backupFailed,
}: EditorErrorFallbackProps): React.ReactElement {
  const isDark = useChromeThemeStore((s) => s.chromeTheme) === "dark";
  const where = label ? `the ${label}` : "the editor";

  const actions = (
    <div className="flex items-center justify-center gap-2">
      <Button variant="default" onClick={onRetry}>
        Try again
      </Button>
      <Button
        variant="secondary"
        onClick={onReload}
      >
        Reload page
      </Button>
    </div>
  );

  const card = (
    <div
      role="alert"
      className={cn(
        "max-w-md rounded-chrome border border-chrome-line bg-chrome-surface p-6 text-center shadow-chrome-2",
        variant === "region" && "mx-auto",
      )}
    >
      <div className="mx-auto mb-3 flex size-9 items-center justify-center rounded-chrome bg-chrome-danger-bg">
        <svg
          className="size-5 text-chrome-danger"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
      </div>
      <p className="text-sm font-medium text-chrome-ink">Something went wrong</p>
      <p className="mt-1 text-sm text-chrome-ink-3">
        {where} hit an unexpected error. Try again to keep editing, or reload
        after backing up your latest changes.
      </p>
      {error.message && (
        <p className="mt-2 break-words text-xs text-chrome-danger">
          {error.message}
        </p>
      )}
      {backupFailed && (
        <p className="mt-2 text-sm text-chrome-danger">
          Couldn&apos;t back up your changes. This tab is still open and your edits
          are still here. Try again to keep editing, or free up browser storage
          before reloading.
        </p>
      )}
      <div className="mt-4">{actions}</div>
    </div>
  );

  if (variant === "region") {
    return (
      <div className="flex h-full w-full items-center justify-center bg-chrome-bg p-6">
        {card}
      </div>
    );
  }

  // Screen variant re-establishes the `data-editor` chrome scope (+ dark class)
  // because it can be mounted OUTSIDE EditorLayout's `data-editor` div.
  return (
    <div
      data-editor
      translate="no"
      className={cn(
        "flex h-screen w-full items-center justify-center bg-chrome-bg p-6",
        isDark && "dark",
      )}
    >
      {card}
    </div>
  );
}
