/**
 * MobileEditorSheet tests: snap maths and the keyboard-operable resize handle.
 * Pointer dragging needs real layout and is verified in the browser.
 */
import { describe, expect, it, vi } from "vitest";
import { createRef } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MobileEditorSheet, nearestSnap, SHEET_DEFAULT, SHEET_SNAPS } from "../MobileEditorSheet";

function renderSheet(onClose = vi.fn()) {
  const containerRef = createRef<HTMLDivElement>();
  render(
    <div ref={containerRef}>
      <MobileEditorSheet containerRef={containerRef} onClose={onClose}>
        <p>Sidebar content</p>
      </MobileEditorSheet>
    </div>,
  );
  return { onClose, handle: screen.getByRole("separator", { name: "Resize editor panel" }) };
}

describe("nearestSnap", () => {
  it("snaps to the closest height", () => {
    expect(nearestSnap(0.35)).toBe(0.4);
    expect(nearestSnap(0.52)).toBe(0.6);
    expect(nearestSnap(0.8)).toBe(0.9);
    expect(nearestSnap(1)).toBe(0.9);
  });
});

describe("MobileEditorSheet", () => {
  it("renders its content in a labelled region at the default height", () => {
    const { handle } = renderSheet();
    expect(screen.getByRole("region", { name: "Editor panel" })).toHaveTextContent("Sidebar content");
    expect(handle).toHaveAttribute("aria-valuenow", String(SHEET_DEFAULT * 100));
    expect(handle).toHaveAttribute("aria-valuemin", String(SHEET_SNAPS[0] * 100));
    expect(handle).toHaveAttribute("aria-valuemax", String(SHEET_SNAPS[2] * 100));
  });

  it("steps through the snap heights with the arrow keys", () => {
    const { handle } = renderSheet();
    fireEvent.keyDown(handle, { key: "ArrowUp" });
    expect(handle).toHaveAttribute("aria-valuenow", "90");
    fireEvent.keyDown(handle, { key: "ArrowUp" });
    expect(handle).toHaveAttribute("aria-valuenow", "90");
    fireEvent.keyDown(handle, { key: "ArrowDown" });
    fireEvent.keyDown(handle, { key: "ArrowDown" });
    expect(handle).toHaveAttribute("aria-valuenow", "40");
  });

  it("closes on ArrowDown from the lowest height, and on Escape", () => {
    const { handle, onClose } = renderSheet();
    fireEvent.keyDown(handle, { key: "ArrowDown" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(handle, { key: "ArrowDown" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(handle, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
