import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { CardSpanHandle } from "@/components/public/CardSpanHandle";

// jsdom's PointerEvent shim (added in setup.ts) does not implement the pointer
// capture API. Patch it onto HTMLElement before each test so the component's
// setPointerCapture / hasPointerCapture / releasePointerCapture calls don't
// throw.
beforeEach(() => {
  if (!HTMLElement.prototype.setPointerCapture) {
    HTMLElement.prototype.setPointerCapture = vi.fn();
  }
  if (!HTMLElement.prototype.hasPointerCapture) {
    HTMLElement.prototype.hasPointerCapture = vi.fn().mockReturnValue(false);
  }
  if (!HTMLElement.prototype.releasePointerCapture) {
    HTMLElement.prototype.releasePointerCapture = vi.fn();
  }
});

// ── Helpers ───────────────────────────────────────────────────────────────

function renderHandle(
  overrides: Partial<React.ComponentProps<typeof CardSpanHandle>> = {},
) {
  const onPreview = vi.fn();
  const onCommit = vi.fn();
  const utils = render(
    <CardSpanHandle
      span={1}
      cols={3}
      onPreview={onPreview}
      onCommit={onCommit}
      {...overrides}
    />,
  );
  return { ...utils, onPreview, onCommit };
}

/** Fire a pointer-down/up sequence without moving (simulates a tap/click). */
function tap(btn: Element, clientX = 100) {
  fireEvent.pointerDown(btn, { clientX, pointerId: 1 });
  fireEvent.pointerUp(btn, { clientX, pointerId: 1 });
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe("CardSpanHandle — rendering", () => {
  it("renders a button element", () => {
    const { getByRole } = renderHandle();
    expect(getByRole("button")).toBeTruthy();
  });

  it("shows 'Widen card to 2 columns' aria-label when span < maxSpan", () => {
    const { getByRole } = renderHandle({ span: 1, cols: 3 });
    expect(getByRole("button", { name: "Widen card to 2 columns" })).toBeTruthy();
  });

  it("shows 'Shrink card to 1 column' aria-label when span equals maxSpan", () => {
    const { getByRole } = renderHandle({ span: 2, cols: 3 });
    expect(getByRole("button", { name: "Shrink card to 1 column" })).toBeTruthy();
  });
});

describe("CardSpanHandle — click / tap (no drag movement)", () => {
  it("commits to maxSpan when tapped while span is 1", () => {
    const { getByRole, onCommit } = renderHandle({ span: 1, cols: 3 });
    tap(getByRole("button"));
    expect(onCommit).toHaveBeenCalledWith(2);
  });

  it("commits to 1 when tapped while already at maxSpan", () => {
    const { getByRole, onCommit } = renderHandle({ span: 2, cols: 3 });
    tap(getByRole("button"));
    expect(onCommit).toHaveBeenCalledWith(1);
  });
});

describe("CardSpanHandle — keyboard navigation", () => {
  it("commits maxSpan on ArrowRight", () => {
    const { getByRole, onCommit } = renderHandle({ span: 1, cols: 4 });
    fireEvent.keyDown(getByRole("button"), { key: "ArrowRight" });
    expect(onCommit).toHaveBeenCalledWith(2);
  });

  it("commits 1 on ArrowLeft", () => {
    const { getByRole, onCommit } = renderHandle({ span: 2, cols: 4 });
    fireEvent.keyDown(getByRole("button"), { key: "ArrowLeft" });
    expect(onCommit).toHaveBeenCalledWith(1);
  });

  it("toggles on Enter (span 1 → maxSpan)", () => {
    const { getByRole, onCommit } = renderHandle({ span: 1, cols: 3 });
    fireEvent.keyDown(getByRole("button"), { key: "Enter" });
    expect(onCommit).toHaveBeenCalledWith(2);
  });

  it("toggles on Space (span maxSpan → 1)", () => {
    const { getByRole, onCommit } = renderHandle({ span: 2, cols: 3 });
    fireEvent.keyDown(getByRole("button"), { key: " " });
    expect(onCommit).toHaveBeenCalledWith(1);
  });

  it("ignores unrelated keys", () => {
    const { getByRole, onCommit } = renderHandle({ span: 1, cols: 3 });
    fireEvent.keyDown(getByRole("button"), { key: "Tab" });
    expect(onCommit).not.toHaveBeenCalled();
  });
});

describe("CardSpanHandle — drag behaviour", () => {
  it("calls onPreview during pointer move when movement exceeds the slop threshold", () => {
    const { getByRole, onPreview } = renderHandle({ span: 1, cols: 3 });
    const btn = getByRole("button");

    // Give the button's parentElement a known bounding rect.
    const fakeParent = document.createElement("div");
    fakeParent.getBoundingClientRect = () =>
      ({ width: 300 }) as DOMRect;
    Object.defineProperty(btn, "parentElement", {
      value: fakeParent,
      configurable: true,
    });

    fireEvent.pointerDown(btn, { clientX: 0, pointerId: 1 });
    // Move > 4 px slop to register as a drag.
    fireEvent.pointerMove(btn, { clientX: 200 });
    expect(onPreview).toHaveBeenCalled();
  });

  it("commits the dragged span on pointer up after movement", () => {
    const { getByRole, onCommit } = renderHandle({ span: 1, cols: 3 });
    const btn = getByRole("button");

    const fakeParent = document.createElement("div");
    fakeParent.getBoundingClientRect = () =>
      ({ width: 300 }) as DOMRect;
    Object.defineProperty(btn, "parentElement", {
      value: fakeParent,
      configurable: true,
    });

    fireEvent.pointerDown(btn, { clientX: 0, pointerId: 1 });
    fireEvent.pointerMove(btn, { clientX: 200 }); // marks moved=true
    fireEvent.pointerUp(btn, { clientX: 200, pointerId: 1 });
    // slotWidth = 300/1 = 300; dx=200 → round(200/300)=1 → startSpan(1)+1 = 2
    expect(onCommit).toHaveBeenCalledWith(2);
  });

  it("clamps committed span to maxSpan when dragged far right", () => {
    const { getByRole, onCommit } = renderHandle({ span: 1, cols: 3 });
    const btn = getByRole("button");

    const fakeParent = document.createElement("div");
    fakeParent.getBoundingClientRect = () =>
      ({ width: 200 }) as DOMRect;
    Object.defineProperty(btn, "parentElement", {
      value: fakeParent,
      configurable: true,
    });

    fireEvent.pointerDown(btn, { clientX: 0, pointerId: 1 });
    fireEvent.pointerMove(btn, { clientX: 1000 });
    fireEvent.pointerUp(btn, { clientX: 1000, pointerId: 1 });
    expect(onCommit).toHaveBeenCalledWith(2); // maxSpan in a 3-col row
  });

  it("clamps committed span to 1 when dragged far left", () => {
    const { getByRole, onCommit } = renderHandle({ span: 2, cols: 3 });
    const btn = getByRole("button");

    const fakeParent = document.createElement("div");
    fakeParent.getBoundingClientRect = () =>
      ({ width: 200 }) as DOMRect;
    Object.defineProperty(btn, "parentElement", {
      value: fakeParent,
      configurable: true,
    });

    fireEvent.pointerDown(btn, { clientX: 200, pointerId: 1 });
    fireEvent.pointerMove(btn, { clientX: -1000 });
    fireEvent.pointerUp(btn, { clientX: -1000, pointerId: 1 });
    expect(onCommit).toHaveBeenCalledWith(1);
  });
});

describe("CardSpanHandle — 2-column row", () => {
  it("shows 'Shrink card to 1 column' when span=2 and cols=2 (maxSpan clamped to 2)", () => {
    const { getByRole } = renderHandle({ span: 2, cols: 2 });
    expect(getByRole("button", { name: "Shrink card to 1 column" })).toBeTruthy();
  });
});
