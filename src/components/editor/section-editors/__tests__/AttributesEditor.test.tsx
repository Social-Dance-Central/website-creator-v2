import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AttributesEditor from "../AttributesEditor";

function setup(content: Record<string, unknown> = {}) {
  const onContentChange = vi.fn();
  render(
    <AttributesEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
    />,
  );
  return { onContentChange };
}

describe("AttributesEditor", () => {
  describe("rendering", () => {
    it("shows Alignment and Feature Attributes labels", () => {
      setup();
      expect(screen.getByText("Alignment")).toBeInTheDocument();
      expect(screen.getByText("Feature Attributes")).toBeInTheDocument();
    });

    it("renders existing attribute badges", () => {
      setup({ attributes: [{ label: "Wheelchair Accessible", icon: "check" }] });
      expect(screen.getByText("Wheelchair Accessible")).toBeInTheDocument();
    });

    it("renders multiple attributes", () => {
      setup({
        attributes: [
          { label: "Free Parking", icon: "check" },
          { label: "Live Music", icon: "check" },
        ],
      });
      expect(screen.getByText("Free Parking")).toBeInTheDocument();
      expect(screen.getByText("Live Music")).toBeInTheDocument();
    });

    it("normalises string-array attributes to objects", () => {
      // Legacy data: attributes were stored as plain strings
      setup({ attributes: ["Tag One", "Tag Two"] });
      expect(screen.getByText("Tag One")).toBeInTheDocument();
      expect(screen.getByText("Tag Two")).toBeInTheDocument();
    });
  });

  describe("adding attributes", () => {
    it("adds a new attribute via Enter key on the label input", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ attributes: [] });
      const labelInput = screen.getByPlaceholderText("e.g., Wheelchair Accessible");
      await user.type(labelInput, "Test Attr{Enter}");
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { attributes: { label: string }[] };
      expect(lastCall.attributes[0]!.label).toBe("Test Attr");
    });

    it("does not add a duplicate attribute", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        attributes: [{ label: "Existing", icon: "check" }],
      });
      const labelInput = screen.getByPlaceholderText("e.g., Wheelchair Accessible");
      await user.type(labelInput, "Existing{Enter}");
      expect(onContentChange).not.toHaveBeenCalled();
    });

    it("does not add an attribute when the label is empty", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ attributes: [] });
      const labelInput = screen.getByPlaceholderText("e.g., Wheelchair Accessible");
      await user.click(labelInput);
      await user.keyboard("{Enter}");
      expect(onContentChange).not.toHaveBeenCalled();
    });

    it("prepends https:// to a URL missing a scheme", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ attributes: [] });
      const labelInput = screen.getByPlaceholderText("e.g., Wheelchair Accessible");
      const urlInput = screen.getByPlaceholderText("Link URL (optional)");
      await user.type(urlInput, "example.com/page");
      await user.type(labelInput, "My Attr{Enter}");
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { attributes: { url: string }[] };
      expect(lastCall.attributes[0]!.url).toBe("https://example.com/page");
    });

    it("preserves an https:// URL as-is", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ attributes: [] });
      const labelInput = screen.getByPlaceholderText("e.g., Wheelchair Accessible");
      const urlInput = screen.getByPlaceholderText("Link URL (optional)");
      await user.type(urlInput, "https://secure.example.com");
      await user.type(labelInput, "Safe Attr{Enter}");
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { attributes: { url: string }[] };
      expect(lastCall.attributes[0]!.url).toBe("https://secure.example.com");
    });
  });

  describe("removing attributes", () => {
    it("removes an attribute when its × button is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        attributes: [
          { label: "Keep This", icon: "check" },
          { label: "Remove This", icon: "check" },
        ],
      });
      // Each badge has: [icon-trigger] [label text] [link-trigger] [remove-button]
      // The remove button is a plain <button> with an X icon child — it has no text
      // The alignment ToggleGroup items are radio buttons; remove buttons are plain buttons
      // Filter: plain buttons (not radio) that contain an SVG and no text content
      const plainButtons = screen.getAllByRole("button").filter(
        (b) => b.textContent?.trim() === "" && b.querySelector("svg"),
      );
      // The first two are icon-picker triggers, then two remove buttons follow
      // Actually: with 2 attrs, the badge structure renders [icon-btn][link-btn][remove-btn]
      // × buttons have an X-shaped SVG (lucide X icon)
      // Remove buttons are the last button in each badge
      // Simplest: there are 6 plain buttons for 2 attrs (3 per badge)
      // Skip alignment toggle items (they are role="radio"), and the add icon-picker button
      // Just click the last plain button (last badge's remove) and verify
      await user.click(plainButtons.at(-1)!);
      expect(onContentChange).toHaveBeenCalled();
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { attributes: { label: string }[] };
      expect(lastCall.attributes).toHaveLength(1);
    });
  });

  describe("alignment", () => {
    it("calls onContentChange with alignment when a toggle item is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ alignment: "left", attributes: [] });
      // ToggleGroupItems render as buttons with aria-pressed (not radio)
      // The alignment group has 3 items: left, center, right
      // They are inside the toggle-group div — get by data-slot
      const toggleItems = document.querySelectorAll('[data-slot="toggle-group-item"]');
      // center is index 1
      await user.click(toggleItems[1] as HTMLElement);
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ alignment: "center" }),
      );
    });
  });
});
