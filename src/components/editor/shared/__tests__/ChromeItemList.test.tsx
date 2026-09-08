/**
 * ChromeItemList tests — the shared repeatable-list control behind social +
 * footer links. Covers the three behaviours the design brief mandates:
 *  - Add appends a row and focuses its first control.
 *  - Delete is immediate and UNDOABLE — no confirmation dialog appears.
 *  - Alt+↓ reorders and fires a polite live-region announcement.
 */
import { useState } from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Star } from "lucide-react";
import { ChromeItemList } from "../ChromeItemList";

interface Item {
  id: string;
  name: string;
}

/** Stateful harness so add/reorder actually mutate the rendered list. */
function Harness({
  initial,
  onReorderSpy,
}: {
  initial: Item[];
  onReorderSpy?: (from: number, to: number) => void;
}) {
  const [items, setItems] = useState<Item[]>(initial);
  return (
    <ChromeItemList
      items={items}
      getKey={(item) => item.id}
      onAdd={() => {
        setItems((prev) => [...prev, { id: `id-${String(prev.length)}`, name: `Item ${String(prev.length + 1)}` }]);
      }}
      onReorder={(from, to) => {
        onReorderSpy?.(from, to);
        setItems((prev) => {
          const next = [...prev];
          const [moved] = next.splice(from, 1);
          if (moved) next.splice(to, 0, moved);
          return next;
        });
      }}
      addLabel="Add link"
      emptyLabel="No links yet"
      renderItem={(item, index) => ({
        icon: <Star />,
        label: item.name,
        onDelete: () => {
          setItems((prev) => prev.filter((_, i) => i !== index));
        },
        name: (
          <input aria-label={`name ${String(index + 1)}`} defaultValue={item.name} />
        ),
        control: (
          <input aria-label={`url ${String(index + 1)}`} placeholder="https://..." />
        ),
      })}
    />
  );
}

describe("ChromeItemList", () => {
  it("shows the empty-state label and the add row inside the border", () => {
    render(<Harness initial={[]} />);
    expect(screen.getByText("No links yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add link" })).toBeInTheDocument();
  });

  it("add appends a row and focuses its first control", async () => {
    const user = userEvent.setup();
    render(<Harness initial={[{ id: "a", name: "Alpha" }]} />);

    await user.click(screen.getByRole("button", { name: "Add link" }));

    // A second row now exists…
    const secondControl = screen.getByLabelText("name 2");
    expect(secondControl).toBeInTheDocument();
    // …and its first control is focused.
    expect(secondControl).toHaveFocus();
  });

  it("delete is immediate with NO confirmation dialog", async () => {
    const user = userEvent.setup();
    render(<Harness initial={[{ id: "a", name: "Alpha" }, { id: "b", name: "Beta" }]} />);

    await user.click(screen.getByRole("button", { name: "Remove Alpha" }));

    // Removed straight away — no alertdialog is ever mounted.
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("name 2")).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("Beta")).toBeInTheDocument();
  });

  it("Alt+↓ on a row reorders it and announces the move", async () => {
    const user = userEvent.setup();
    const onReorderSpy = vi.fn();
    render(
      <Harness
        initial={[{ id: "a", name: "Alpha" }, { id: "b", name: "Beta" }]}
        onReorderSpy={onReorderSpy}
      />,
    );

    // Focus a control inside the first row, then Alt+ArrowDown.
    const firstName = screen.getByLabelText("name 1");
    firstName.focus();
    await user.keyboard("{Alt>}{ArrowDown}{/Alt}");

    expect(onReorderSpy).toHaveBeenCalledWith(0, 1);

    // Our polite live region announces the keyboard move. (dnd-kit's DndContext
    // renders its own separate role="status" region, so target the text directly.)
    expect(screen.getByText("Moved Alpha to position 2 of 2")).toBeInTheDocument();
  });

  it("Alt+↑ on the first row is a no-op (cannot move up)", async () => {
    const user = userEvent.setup();
    const onReorderSpy = vi.fn();
    render(
      <Harness
        initial={[{ id: "a", name: "Alpha" }, { id: "b", name: "Beta" }]}
        onReorderSpy={onReorderSpy}
      />,
    );

    const firstName = screen.getByLabelText("name 1");
    firstName.focus();
    await user.keyboard("{Alt>}{ArrowUp}{/Alt}");

    expect(onReorderSpy).not.toHaveBeenCalled();
  });

  it("delete button's accessible name includes the item name", () => {
    render(<Harness initial={[{ id: "a", name: "Alpha" }]} />);
    const removeBtn = screen.getByRole("button", { name: "Remove Alpha" });
    // Lives inside the item row alongside the reorder grip.
    const row = removeBtn.closest("li");
    expect(row).not.toBeNull();
    expect(within(row!).getByRole("button", { name: "Reorder Alpha" })).toBeInTheDocument();
  });
});
