import React, { Component, ErrorInfo, ReactNode } from "react";
import { AlertTriangle, RefreshCw, RotateCcw } from "lucide-react";
import { Button } from "./button";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackMessage?: string;
  resetKey?: string | number;
  maxRetries?: number;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  retryCount: number;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null, retryCount: 0 };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    // Reset error state when resetKey changes
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, error: null, retryCount: 0 });
    }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error("=== ErrorBoundary CAUGHT ===");
    console.error("Error:", error);
    console.error("Error message:", error.message);
    console.error("Error stack:", error.stack);
    console.error("Component stack:", errorInfo.componentStack);
    console.error("=== END ErrorBoundary ===");
  }

  handleRetry = (): void => {
    this.setState((prevState) => ({
      hasError: false,
      error: null,
      retryCount: prevState.retryCount + 1,
    }));
  };

  handleRefreshPage = (): void => {
    window.location.reload();
  };

  render(): ReactNode {
    const maxRetries = this.props.maxRetries ?? 3;
    const retriesExhausted = this.state.retryCount >= maxRetries;

    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center p-6 text-center space-y-4 rounded-lg border-2 border-destructive bg-destructive/10 min-h-[200px]">
          <AlertTriangle className="h-10 w-10 text-destructive" />
          <div className="space-y-1">
            <h3 className="font-semibold text-foreground">
              {this.props.fallbackMessage || "Something went wrong"}
            </h3>
            <p className="text-sm text-muted-foreground">
              {retriesExhausted
                ? "Multiple retry attempts failed. Try refreshing the page."
                : "This section encountered an error. Try again or refresh the page."}
            </p>
            {!retriesExhausted && this.state.retryCount > 0 && (
              <p className="text-xs text-muted-foreground">
                Retry attempt {this.state.retryCount} of {maxRetries}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            {!retriesExhausted ? (
              <Button variant="outline" size="sm" onClick={this.handleRetry}>
                <RefreshCw className="h-4 w-4 mr-2" />
                Try Again
              </Button>
            ) : null}
            <Button
              variant={retriesExhausted ? "default" : "ghost"}
              size="sm"
              onClick={this.handleRefreshPage}
            >
              <RotateCcw className="h-4 w-4 mr-2" />
              Refresh Page
            </Button>
          </div>
          {process.env.NODE_ENV === "development" && this.state.error && (
            <details className="text-xs text-muted-foreground mt-2 max-w-full overflow-auto">
              <summary className="cursor-pointer">Error details</summary>
              <pre className="mt-2 text-left p-2 bg-muted rounded text-[10px] overflow-x-auto">
                {this.state.error.message}
              </pre>
            </details>
          )}
        </div>
      );
    }

    return this.props.children;
  }
}
