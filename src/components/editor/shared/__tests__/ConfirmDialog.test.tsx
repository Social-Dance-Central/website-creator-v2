import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "../ConfirmDialog";

interface Item { name: string }

function dialog(target: Item | null, onConfirm = vi.fn(), onClose = vi.fn()) {
  return (
    <ConfirmDialog<Item>
      target={target}
      onClose={onClose}
      onConfirm={onConfirm}
      title={(item) => `Delete ${item.name}?`}
      description={(item) => `${item.name} goes away.`}
      confirmLabel="Delete"
      cancelLabel="Cancel"
    />
  );
}

describe("ConfirmDialog", () => {
  it("is open while a target is set and confirms that target", async () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(dialog({ name: "Spare" }, onConfirm, onClose));
    const box = screen.getByRole("alertdialog");
    expect(within(box).getByText("Delete Spare?")).toBeInTheDocument();
    expect(within(box).getByText("Spare goes away.")).toBeInTheDocument();
    await userEvent.click(within(box).getByRole("button", { name: "Delete" }));
    expect(onConfirm).toHaveBeenCalledWith({ name: "Spare" });
    expect(onClose).toHaveBeenCalled();
  });

  it("Cancel closes without confirming", async () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(dialog({ name: "Spare" }, onConfirm, onClose));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("keeps the last target's wording while it closes, never an empty title (APP-CONSIST-10)", async () => {
    // A close animation that is still running (jsdom has none), so the closing dialog stays mounted.
    const running = { finished: new Promise(() => undefined), pending: true, playState: "running" };
    const getAnimations = vi.fn(() => [running] as unknown as Animation[]);
    Object.defineProperty(HTMLElement.prototype, "getAnimations", { value: getAnimations, configurable: true });
    try {
      const view = render(dialog({ name: "Spare" }));
      view.rerender(dialog(null));
      await new Promise((resolve) => setTimeout(resolve, 50));
      const closing = screen.getByRole("alertdialog", { hidden: true });
      expect(closing).toHaveAttribute("data-closed");
      expect(closing).toHaveTextContent("Delete Spare?");
      expect(closing).toHaveTextContent("Spare goes away.");
    } finally {
      delete (HTMLElement.prototype as { getAnimations?: unknown }).getAnimations;
    }
  });
});
