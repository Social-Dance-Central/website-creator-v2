/**
 * PanelErrorBoundary tests.
 *
 * Verifies that a throwing child renders the error fallback UI.
 * console.error is spied on and suppressed to keep test output clean.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { PanelErrorBoundary } from "../PanelErrorBoundary";

// ── Helpers ────────────────────────────────────────────────────────────────

function ThrowingChild({ message }: { message: string }): ReactNode {
  throw new Error(message);
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("PanelErrorBoundary", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    // Suppress React's error boundary console noise in test output
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  describe("normal children", () => {
    it("renders children when no error is thrown", () => {
      render(
        <PanelErrorBoundary>
          <div data-testid="child">Hello</div>
        </PanelErrorBoundary>,
      );
      expect(screen.getByTestId("child")).toBeInTheDocument();
      expect(screen.getByText("Hello")).toBeInTheDocument();
    });
  });

  describe("error fallback", () => {
    it("renders the fallback UI when a child throws", () => {
      render(
        <PanelErrorBoundary>
          <ThrowingChild message="something broke" />
        </PanelErrorBoundary>,
      );
      expect(screen.getByText(/Panel error:/i)).toBeInTheDocument();
    });

    it("includes the error message in the fallback", () => {
      render(
        <PanelErrorBoundary>
          <ThrowingChild message="widget exploded" />
        </PanelErrorBoundary>,
      );
      expect(screen.getByText(/widget exploded/i)).toBeInTheDocument();
    });

    it("does not render the child when it throws", () => {
      render(
        <PanelErrorBoundary>
          <ThrowingChild message="boom" />
        </PanelErrorBoundary>,
      );
      expect(screen.queryByTestId("child")).not.toBeInTheDocument();
    });

    it("applies destructive text class to the fallback", () => {
      render(
        <PanelErrorBoundary>
          <ThrowingChild message="style test" />
        </PanelErrorBoundary>,
      );
      const fallback = screen.getByText(/Panel error:/i);
      expect(fallback.className).toContain("text-destructive");
    });

    it("suppresses console.error during the throw (spy called)", () => {
      render(
        <PanelErrorBoundary>
          <ThrowingChild message="noise" />
        </PanelErrorBoundary>,
      );
      expect(consoleErrorSpy).toHaveBeenCalled();
    });
  });
});
