/**
 * PanelErrorBoundary tests.
 *
 * Verifies that a throwing child renders the error fallback UI.
 * console.error is spied on and suppressed to keep test output clean.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import type { ReactNode } from "react";
import { PanelErrorBoundary } from "../PanelErrorBoundary";

// ── Helpers ────────────────────────────────────────────────────────────────

function ThrowingChild({ message }: { message: string }): ReactNode {
  throw new Error(message);
}

/**
 * Throws while `control.shouldThrow` is true, renders cleanly once the test
 * flips it off — lets a "Try again" click prove the boundary actually
 * re-mounts its children rather than just clearing the fallback. Driven by an
 * externally-owned flag (not a call counter): React may synchronously
 * re-invoke a throwing component to distinguish a transient render error from
 * a real one, so a "throw only on the Nth call" component can flip past the
 * error before the boundary ever sees it.
 */
function makeThrowsWhile(message: string): {
  Flaky: () => ReactNode;
  control: { shouldThrow: boolean };
} {
  const control = { shouldThrow: true };
  const Flaky = (): ReactNode => {
    if (control.shouldThrow) throw new Error(message);
    return <div data-testid="recovered">Recovered</div>;
  };
  return { Flaky, control };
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

    it("renders a Try again button", () => {
      render(
        <PanelErrorBoundary>
          <ThrowingChild message="boom" />
        </PanelErrorBoundary>,
      );
      expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
    });

    it("clicking Try again re-mounts the children and clears the fallback", () => {
      const { Flaky, control } = makeThrowsWhile("transient failure");
      render(
        <PanelErrorBoundary>
          <Flaky />
        </PanelErrorBoundary>,
      );
      expect(screen.getByText(/Panel error:/i)).toBeInTheDocument();

      control.shouldThrow = false;
      fireEvent.click(screen.getByRole("button", { name: /try again/i }));

      expect(screen.queryByText(/Panel error:/i)).not.toBeInTheDocument();
      expect(screen.getByTestId("recovered")).toBeInTheDocument();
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
