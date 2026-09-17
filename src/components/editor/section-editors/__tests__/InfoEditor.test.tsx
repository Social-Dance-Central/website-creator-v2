/**
 * InfoEditor tests.
 *
 * Mocks: RichTextEditor (heavy sub-component).
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import InfoEditor from "../InfoEditor";

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("@/components/editor/shared/RichTextEditor", () => ({
  RichTextEditor: () => <div data-testid="rich-text-editor" />,
}));

// ── Helpers ────────────────────────────────────────────────────────────────

function setup(content: Record<string, unknown> = {}) {
  const onContentChange = vi.fn();
  render(
    <InfoEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
    />,
  );
  return { onContentChange };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("InfoEditor", () => {
  describe("empty state", () => {
    it("renders the Add Item button when no items exist", () => {
      setup();
      expect(screen.getByRole("button", { name: /Add Item/i })).toBeInTheDocument();
    });

    it("shows the empty-state message when items array is empty", () => {
      setup({ items: [] });
      expect(screen.getByText(/No items yet/i)).toBeInTheDocument();
    });
  });

  describe("rendering existing items", () => {
    it("renders a card for each item", () => {
      setup({
        items: [
          { title: "FAQ 1", content: "Answer 1" },
          { title: "FAQ 2", content: "Answer 2" },
        ],
      });
      expect(screen.getByText("Item 1")).toBeInTheDocument();
      expect(screen.getByText("Item 2")).toBeInTheDocument();
    });

    it("shows the title input with the existing value", () => {
      setup({
        items: [{ title: "What to bring?", content: "" }],
      });
      expect(screen.getByDisplayValue("What to bring?")).toBeInTheDocument();
    });

    it("renders a RichTextEditor for the item content", () => {
      setup({ items: [{ title: "Q", content: "A" }] });
      expect(screen.getByTestId("rich-text-editor")).toBeInTheDocument();
    });

    it("renders an 'Open by default' switch for each item", () => {
      setup({ items: [{ title: "Q", content: "", openByDefault: false }] });
      expect(screen.getByRole("switch")).toBeInTheDocument();
    });

    it("shows the switch as checked when openByDefault is true", () => {
      setup({ items: [{ title: "Q", content: "", openByDefault: true }] });
      expect(screen.getByRole("switch")).toBeChecked();
    });
  });

  describe("adding an item", () => {
    it("calls onContentChange with a new empty item when Add Item is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ items: [] });
      await user.click(screen.getByRole("button", { name: /Add Item/i }));
      expect(onContentChange).toHaveBeenCalledWith({
        items: [{ id: expect.any(String), title: "", content: "" }],
      });
    });

    it("appends to existing items", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        items: [{ title: "Existing", content: "Text" }],
      });
      await user.click(screen.getByRole("button", { name: /Add Item/i }));
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as {
        items: unknown[];
      };
      expect(lastCall.items).toHaveLength(2);
    });
  });

  describe("removing an item", () => {
    it("calls onContentChange with the item removed when trash button is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        items: [{ title: "Remove Me", content: "" }],
      });
      // Items render via ChromeItemList — delete is a red Trash2 bin
      // (text-chrome-danger); Add Item is the list's own last-row button.
      const trashBtns = screen.getAllByRole("button").filter((b) =>
        b.className.includes("text-chrome-danger"),
      );
      await user.click(trashBtns[0]!);
      expect(onContentChange).toHaveBeenCalledWith({ items: [] });
    });
  });

  describe("updating item title", () => {
    it("calls onContentChange with updated title when the title input changes", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        items: [{ title: "", content: "" }],
      });
      const titleInput = screen.getByPlaceholderText("e.g., What should I bring?");
      await user.type(titleInput, "Z");
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as {
        items: Array<{ title: string }>;
      };
      expect(lastCall.items[0]?.title).toContain("Z");
    });
  });

  describe("open-by-default toggle", () => {
    it("calls onContentChange with openByDefault true for the toggled item only", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        items: [
          { title: "Q1", content: "", openByDefault: false },
          { title: "Q2", content: "", openByDefault: false },
        ],
      });
      const switches = screen.getAllByRole("switch");
      // Click switch for item 1 (index 0)
      await user.click(switches[0]!);
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as {
        items: Array<{ openByDefault: boolean }>;
      };
      expect(lastCall.items[0]?.openByDefault).toBe(true);
      // Only one item should be open by default at a time
      expect(lastCall.items[1]?.openByDefault).toBe(false);
    });

    it("sets all other items openByDefault to false when one is toggled on", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        items: [
          { title: "Q1", content: "", openByDefault: true },
          { title: "Q2", content: "", openByDefault: false },
        ],
      });
      const switches = screen.getAllByRole("switch");
      // Toggle item 2 on
      await user.click(switches[1]!);
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as {
        items: Array<{ openByDefault: boolean }>;
      };
      expect(lastCall.items[0]?.openByDefault).toBe(false);
      expect(lastCall.items[1]?.openByDefault).toBe(true);
    });
  });
});
