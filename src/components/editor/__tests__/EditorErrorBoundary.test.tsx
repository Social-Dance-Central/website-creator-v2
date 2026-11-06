/**
 * EditorErrorBoundary tests.
 *
 * Covers both fallback variants, the retry (reset) recovery path, and the
 * telemetry seam. console.error is spied/suppressed to keep React's error
 * boundary noise out of the test output.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { EditorErrorBoundary } from "../EditorErrorBoundary";
import * as reportErrorModule from "@/lib/report-error";

// ── Helpers ────────────────────────────────────────────────────────────────

function ThrowingChild({ message }: { message: string }): ReactNode {
  throw new Error(message);
}

/**
 * Child whose throwing is controlled by an external flag, so a test can flip it
 * off and prove that a boundary reset re-renders healthy children (rather than
 * staying latched in the fallback).
 */
let childShouldThrow = true;
function FlaggedChild(): ReactNode {
  if (childShouldThrow) throw new Error("controlled throw");
  return <span data-testid="child">recovered</span>;
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("EditorErrorBoundary", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    vi.restoreAllMocks();
  });

  describe("normal children", () => {
    it("renders children when no error is thrown", () => {
      render(
        <EditorErrorBoundary>
          <div data-testid="child">Hello</div>
        </EditorErrorBoundary>,
      );
      expect(screen.getByTestId("child")).toBeInTheDocument();
    });
  });

  describe("error fallback", () => {
    it("renders the recovery card and hides the child when a child throws", () => {
      render(
        <EditorErrorBoundary>
          <ThrowingChild message="widget exploded" />
        </EditorErrorBoundary>,
      );
      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(screen.getByText("Something went wrong")).toBeInTheDocument();
      expect(screen.getByText(/widget exploded/i)).toBeInTheDocument();
      expect(screen.queryByTestId("child")).not.toBeInTheDocument();
    });

    it('screen variant re-establishes a data-editor chrome scope', () => {
      const { container } = render(
        <EditorErrorBoundary variant="screen">
          <ThrowingChild message="boom" />
        </EditorErrorBoundary>,
      );
      expect(container.querySelector("[data-editor]")).not.toBeNull();
    });

    it("region variant references the label in the message", () => {
      render(
        <EditorErrorBoundary variant="region" label="preview">
          <ThrowingChild message="boom" />
        </EditorErrorBoundary>,
      );
      expect(screen.getByText(/the preview hit an unexpected error/i)).toBeInTheDocument();
    });

    it("offers Try again and Reload page actions", () => {
      render(
        <EditorErrorBoundary>
          <ThrowingChild message="boom" />
        </EditorErrorBoundary>,
      );
      expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /reload page/i })).toBeInTheDocument();
    });
  });

  describe("recovery", () => {
    it("Try again clears the boundary and re-renders children once the throw stops", async () => {
      const user = userEvent.setup();
      childShouldThrow = true;
      render(
        <EditorErrorBoundary>
          <FlaggedChild />
        </EditorErrorBoundary>,
      );
      // Initially in the error state.
      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(screen.queryByTestId("child")).not.toBeInTheDocument();

      // The underlying condition is resolved, then the user retries.
      childShouldThrow = false;
      await user.click(screen.getByRole("button", { name: /try again/i }));

      // Boundary reset → children re-render successfully; fallback is gone.
      expect(screen.getByTestId("child")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  describe("reload", () => {
    it("Reload page reloads the document (the collab provider re-hydrates it)", async () => {
      const user = userEvent.setup();
      const reload = vi.fn();
      // jsdom's real Location.reload is non-configurable: override only the lookup.
      vi.stubGlobal("window", new Proxy(window, {
        get(target, key) {
          return key === "location" ? { reload } : Reflect.get(target, key);
        },
      }));
      render(
        <EditorErrorBoundary>
          <ThrowingChild message="boom" />
        </EditorErrorBoundary>,
      );
      await user.click(screen.getByRole("button", { name: /reload page/i }));
      expect(reload).toHaveBeenCalledOnce();
      vi.unstubAllGlobals();
    });
  });

  describe("telemetry", () => {
    it("reports the caught error with boundary context", () => {
      const spy = vi.spyOn(reportErrorModule, "reportError");
      render(
        <EditorErrorBoundary label="preview">
          <ThrowingChild message="tracked" />
        </EditorErrorBoundary>,
      );
      expect(spy).toHaveBeenCalledTimes(1);
      const [err, ctx] = spy.mock.calls[0]!;
      expect((err as Error).message).toBe("tracked");
      expect(ctx).toMatchObject({ boundary: "preview" });
    });

    it("defaults the boundary label to 'editor' when unlabelled", () => {
      const spy = vi.spyOn(reportErrorModule, "reportError");
      render(
        <EditorErrorBoundary>
          <ThrowingChild message="x" />
        </EditorErrorBoundary>,
      );
      expect(spy.mock.calls[0]![1]).toMatchObject({ boundary: "editor" });
    });
  });
});
