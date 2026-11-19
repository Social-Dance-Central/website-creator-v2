/**
 * RichTextEditor accessibility tests (§10 rules 5, 10 — toolbar semantics,
 * labels). Complements the coverage tests: this file only checks a11y
 * surface (role/label on the toolbar, accessible names on every toolbar
 * control, no axe violations).
 *
 * jsdom polyfills for ProseMirror are duplicated from RichTextEditor.test.tsx
 * (kept local per that file's own note — they must not leak into other
 * suites via src/test/setup.ts).
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import { RichTextEditor } from "../RichTextEditor";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

vi.mock("@/lib/media-upload", () => ({
  uploadImage: vi.fn(),
  uploadVideo: vi.fn(),
  enqueueImageVariants: vi.fn().mockResolvedValue(undefined),
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyGlobal = any;

let _origGetClientRects: (() => DOMRectList) | undefined;
let _origGetBoundingClientRect: (() => DOMRect) | undefined;
let _origResizeObserver: AnyGlobal;
let _origElementFromPoint: AnyGlobal;

beforeAll(() => {
  // eslint-disable-next-line @typescript-eslint/unbound-method
  _origGetClientRects = Range.prototype.getClientRects;
  // eslint-disable-next-line @typescript-eslint/unbound-method
  _origGetBoundingClientRect = Range.prototype.getBoundingClientRect;

  Range.prototype.getClientRects = function () {
    return { length: 0, item: () => null, [Symbol.iterator]: function* () {} } as unknown as DOMRectList;
  };
  Range.prototype.getBoundingClientRect = function () {
    return { top: 0, left: 0, bottom: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
  };

  _origResizeObserver = (globalThis as AnyGlobal).ResizeObserver;
  (globalThis as AnyGlobal).ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };

  _origElementFromPoint = document.elementFromPoint ? document.elementFromPoint.bind(document) : undefined;
  document.elementFromPoint = () => null;

  if (typeof (globalThis as AnyGlobal).ClipboardEvent === "undefined") {
    (globalThis as AnyGlobal).ClipboardEvent = class ClipboardEvent extends Event {
      clipboardData = null;
    };
  }
  if (typeof (globalThis as AnyGlobal).DragEvent === "undefined") {
    (globalThis as AnyGlobal).DragEvent = class DragEvent extends MouseEvent {
      dataTransfer = null;
    };
  }
});

afterAll(() => {
  if (_origGetClientRects !== undefined) Range.prototype.getClientRects = _origGetClientRects;
  if (_origGetBoundingClientRect !== undefined) Range.prototype.getBoundingClientRect = _origGetBoundingClientRect;
  (globalThis as AnyGlobal).ResizeObserver = _origResizeObserver;
  if (_origElementFromPoint !== undefined) document.elementFromPoint = _origElementFromPoint;
});

describe("RichTextEditor accessibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <RichTextEditor content="<p>Hello world</p>" onChange={vi.fn()} />,
    );
    await waitFor(() => {
      expect(document.querySelector("[contenteditable]")).toBeInTheDocument();
    });
    expect(await axe(container)).toHaveNoViolations();
  });

  it("exposes the toolbar via role=toolbar with an accessible name", async () => {
    render(<RichTextEditor content="<p>text</p>" onChange={vi.fn()} />);
    await waitFor(() => {
      expect(document.querySelector("[contenteditable]")).toBeInTheDocument();
    });
    const toolbar = screen.getByRole("toolbar", { name: "Text formatting" });
    expect(toolbar).toHaveAttribute("aria-orientation", "horizontal");
  });

  it("gives every toolbar button an accessible name (aria-label or title)", async () => {
    render(<RichTextEditor content="<p>text</p>" onChange={vi.fn()} />);
    await waitFor(() => {
      expect(document.querySelector("[contenteditable]")).toBeInTheDocument();
    });
    const toolbar = screen.getByRole("toolbar", { name: "Text formatting" });
    const buttons = Array.from(toolbar.querySelectorAll("button"));
    expect(buttons.length).toBeGreaterThan(8);
    const unnamed = buttons.filter((b) => {
      const hasAriaLabel = b.hasAttribute("aria-label") && b.getAttribute("aria-label")!.trim() !== "";
      const hasTitle = b.hasAttribute("title") && b.getAttribute("title")!.trim() !== "";
      const hasText = (b.textContent ?? "").trim() !== "";
      return !hasAriaLabel && !hasTitle && !hasText;
    });
    expect(unnamed.map((b) => b.outerHTML)).toEqual([]);
  });

  it("keeps exactly one toolbar button in the roving tab sequence (tabIndex 0)", async () => {
    render(<RichTextEditor content="<p>text</p>" onChange={vi.fn()} />);
    await waitFor(() => {
      expect(document.querySelector("[contenteditable]")).toBeInTheDocument();
    });
    const toolbar = screen.getByRole("toolbar", { name: "Text formatting" });
    const buttons = Array.from(toolbar.querySelectorAll("button")).filter((b) => !b.disabled);
    const tabbable = buttons.filter((b) => b.tabIndex === 0);
    expect(tabbable.length).toBe(1);
    const rest = buttons.filter((b) => b !== tabbable[0]);
    expect(rest.every((b) => b.tabIndex === -1)).toBe(true);
  });

  describe("phone toolbar (essentials + More)", () => {
    it("keeps the essentials always visible and collapses the rest behind More below sm", async () => {
      render(<RichTextEditor content="<p>text</p>" onChange={vi.fn()} />);
      await waitFor(() => { expect(document.querySelector("[contenteditable]")).toBeInTheDocument(); });
      for (const name of ["Bold", "Italic", "Bullet list", "Link"]) {
        expect(screen.getByRole("button", { name })).not.toHaveClass("max-sm:hidden");
      }
      for (const name of ["Underline", "Strikethrough", "Numbered list", "Quote"]) {
        expect(screen.getByRole("button", { name })).toHaveClass("max-sm:hidden");
      }
      expect(screen.getByRole("button", { name: "More formatting options" })).toHaveClass("sm:hidden");
    });

    it("reveals every tool when More is pressed, and offers Fewer to collapse again", async () => {
      render(<RichTextEditor content="<p>text</p>" onChange={vi.fn()} />);
      await waitFor(() => { expect(document.querySelector("[contenteditable]")).toBeInTheDocument(); });
      screen.getByRole("button", { name: "More formatting options" }).click();
      await waitFor(() => {
        expect(screen.getByRole("button", { name: "Underline" })).not.toHaveClass("max-sm:hidden");
      });
      const fewer = screen.getByRole("button", { name: "Fewer formatting options" });
      expect(fewer).toHaveAttribute("aria-pressed", "true");
    });
  });
});
