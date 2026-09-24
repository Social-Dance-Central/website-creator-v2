import React from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { reportError } from "@/lib/report-error";

interface PanelErrorBoundaryState {
  error: Error | null;
}

export class PanelErrorBoundary extends React.Component<
  { children: React.ReactNode },
  PanelErrorBoundaryState
> {
  state: PanelErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): PanelErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    reportError(error, { boundary: "panel", componentStack: info.componentStack });
  }

  // Mirrors EditorErrorBoundary.handleRetry: clear the error so the panel
  // re-mounts. The caller also keys this boundary to the active tab (and, for
  // individually-boundaried sub-panels, their id) so switching context already
  // clears a crash — this button is the same recovery for staying put.
  private handleRetry = (): void => {
    this.setState({ error: null });
  };

  render() {
    if (this.state.error) {
      return (
        <PanelErrorFallback message={this.state.error.message} onRetry={this.handleRetry} />
      );
    }
    return this.props.children;
  }
}

// Class components can't use hooks, so the error fallback is a separate
// functional component (mirrors EditorErrorBoundary's EditorErrorFallback).
function PanelErrorFallback({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  const { t } = useTranslation("editor");
  return (
    <div className="p-4 text-sm">
      <p className="text-destructive">{t("Panel error: {{message}}", { message })}</p>
      <Button
        variant="secondary"
        size="sm"
        className="mt-2"
        onClick={onRetry}
      >
        {t("Try again")}
      </Button>
    </div>
  );
}
