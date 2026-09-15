import React from "react";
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
        <div className="p-4 text-sm">
          <p className="text-destructive">Panel error: {this.state.error.message}</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-2"
            onClick={this.handleRetry}
          >
            Try again
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}
