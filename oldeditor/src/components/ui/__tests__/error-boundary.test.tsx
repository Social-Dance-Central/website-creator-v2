import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render } from "@testing-library/react";
import { ErrorBoundary } from "../error-boundary";

// Component that throws an error for testing
const ThrowingComponent = ({ shouldThrow }: { shouldThrow: boolean }) => {
  if (shouldThrow) {
    throw new Error("Test error message");
  }
  return <div>Child content rendered successfully</div>;
};

// Suppress console.error during tests since we're testing error boundaries
const originalError = console.error;
beforeEach(() => {
  console.error = vi.fn();
});
afterEach(() => {
  console.error = originalError;
});

describe("ErrorBoundary", () => {
  it("renders children when no error occurs", () => {
    const { getByText } = render(
      <ErrorBoundary>
        <ThrowingComponent shouldThrow={false} />
      </ErrorBoundary>
    );

    expect(getByText("Child content rendered successfully")).toBeInTheDocument();
  });

  it("renders fallback UI when child component throws", () => {
    const { getByText, getByRole } = render(
      <ErrorBoundary>
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    expect(getByText("Something went wrong")).toBeInTheDocument();
    expect(getByText(/This section encountered an error/)).toBeInTheDocument();
    expect(getByRole("button", { name: /Try Again/i })).toBeInTheDocument();
  });

  it("renders custom fallback message when provided", () => {
    const { getByText } = render(
      <ErrorBoundary fallbackMessage="Custom error message">
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    expect(getByText("Custom error message")).toBeInTheDocument();
  });

  it("resets error state when retry button is clicked", () => {
    let shouldThrow = true;

    const { getByText, getByRole, rerender } = render(
      <ErrorBoundary>
        <ThrowingComponent shouldThrow={shouldThrow} />
      </ErrorBoundary>
    );

    // Verify error UI is shown
    expect(getByText("Something went wrong")).toBeInTheDocument();

    // Simulate fixing the error before retry
    shouldThrow = false;

    // Click retry button
    getByRole("button", { name: /Try Again/i }).click();

    // Rerender with fixed component
    rerender(
      <ErrorBoundary>
        <ThrowingComponent shouldThrow={shouldThrow} />
      </ErrorBoundary>
    );

    // Child should render after retry
    expect(getByText("Child content rendered successfully")).toBeInTheDocument();
  });

  it("logs error to console when error is caught", () => {
    render(
      <ErrorBoundary>
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    expect(console.error).toHaveBeenCalled();
  });

  it("shows error details in development mode", () => {
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";

    const { getByText } = render(
      <ErrorBoundary>
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    // Error details should be present
    expect(getByText("Error details")).toBeInTheDocument();
    expect(getByText("Test error message")).toBeInTheDocument();

    process.env.NODE_ENV = originalEnv;
  });

  it("shows retry count after first retry attempt", () => {
    const { getByText, getByRole, rerender } = render(
      <ErrorBoundary>
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    // Click retry - error will recur
    getByRole("button", { name: /Try Again/i }).click();
    rerender(
      <ErrorBoundary>
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    expect(getByText(/Retry attempt 1 of 3/)).toBeInTheDocument();
  });

  it("hides Try Again button after max retries exceeded", () => {
    const { getByRole, queryByRole, rerender } = render(
      <ErrorBoundary maxRetries={2}>
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    // First retry
    getByRole("button", { name: /Try Again/i }).click();
    rerender(
      <ErrorBoundary maxRetries={2}>
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    // Second retry (max reached)
    getByRole("button", { name: /Try Again/i }).click();
    rerender(
      <ErrorBoundary maxRetries={2}>
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    // Try Again should be gone, only Refresh Page remains
    expect(queryByRole("button", { name: /Try Again/i })).not.toBeInTheDocument();
    expect(getByRole("button", { name: /Refresh Page/i })).toBeInTheDocument();
  });

  it("shows exhausted message after max retries", () => {
    const { getByText, getByRole, rerender } = render(
      <ErrorBoundary maxRetries={1}>
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    getByRole("button", { name: /Try Again/i }).click();
    rerender(
      <ErrorBoundary maxRetries={1}>
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    expect(getByText(/Multiple retry attempts failed/)).toBeInTheDocument();
  });

  it("resets error state when resetKey prop changes", () => {
    const { getByText, rerender, queryByText } = render(
      <ErrorBoundary resetKey="key-1">
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    expect(getByText("Something went wrong")).toBeInTheDocument();

    // Change resetKey - this should reset error state
    rerender(
      <ErrorBoundary resetKey="key-2">
        <ThrowingComponent shouldThrow={false} />
      </ErrorBoundary>
    );

    expect(queryByText("Something went wrong")).not.toBeInTheDocument();
    expect(getByText("Child content rendered successfully")).toBeInTheDocument();
  });

  it("always shows Refresh Page button", () => {
    const { getByRole } = render(
      <ErrorBoundary>
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    expect(getByRole("button", { name: /Refresh Page/i })).toBeInTheDocument();
  });

  it("calls window.location.reload when Refresh Page button is clicked (lines 52-53)", () => {
    // Mock window.location.reload
    const reloadMock = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload: reloadMock },
    });

    const { getByRole } = render(
      <ErrorBoundary>
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    getByRole("button", { name: /Refresh Page/i }).click();
    expect(reloadMock).toHaveBeenCalled();
  });
});
