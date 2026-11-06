/**
 * @file OptionalChromeBoundary.tsx
 * @description The error boundary around OPTIONAL lazy chrome: the app-mode chrome chunk
 * (PageChrome → AppPluginChrome) and the compact footer's links sheet (AppFooter →
 * AppFooterLinksSheet). If such a chunk still fails after lazyWithReload's one reload
 * (offline on a bad venue network, a deploy removed the old file) or the chrome throws,
 * it renders nothing and logs it, instead of letting the error reach the exported app's
 * top-level ErrorBoundary, which renders null for a chunk error and would blank the whole
 * page. Logged through the export-safe `logger` (the public bundle ships no Sentry).
 * Export-safe.
 */
import { Component, type ReactNode } from "react";
import { logger } from "@/lib/logger";

export interface OptionalChromeBoundaryProps {
  /** What failed, for the log line (e.g. "app chrome", "footer links sheet"). */
  name: string;
  /** Called once it has failed (e.g. to reset the owner's "open" state). */
  onError?: () => void;
  children: ReactNode;
}

export class OptionalChromeBoundary extends Component<OptionalChromeBoundaryProps, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    logger.error(`[OptionalChromeBoundary] optional ${this.props.name} failed to load; rendering the page without it`, {
      error,
    });
    this.props.onError?.();
  }

  override render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}
