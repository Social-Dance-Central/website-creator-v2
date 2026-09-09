import React from "react";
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

  render() {
    if (this.state.error) {
      return (
        <div className="p-4 text-sm text-destructive">
          Panel error: {this.state.error.message}
        </div>
      );
    }
    return this.props.children;
  }
}
