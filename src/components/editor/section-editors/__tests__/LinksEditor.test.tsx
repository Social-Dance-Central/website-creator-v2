/**
 * LinksEditor tests.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LinksEditor from "../LinksEditor";

function setup(
  content: Record<string, unknown> = {},
  sections?: { id: string; label: string }[],
) {
  const onContentChange = vi.fn();
  render(
    <LinksEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
      sections={sections}
    />,
  );
  return { onContentChange };
}

describe("LinksEditor", () => {
  describe("empty state", () => {
    it("renders the Add Link button when no links exist", () => {
      setup();
      expect(screen.getByRole("button", { name: /Add Link/i })).toBeInTheDocument();
    });

    it("shows the empty-state message when links array is empty", () => {
      setup({ links: [] });
      expect(screen.getByText(/No links yet/i)).toBeInTheDocument();
    });
  });

  describe("adding a link", () => {
    it("calls onContentChange with a new empty link when Add Link is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ links: [] });
      await user.click(screen.getByRole("button", { name: /Add Link/i }));
      expect(onContentChange).toHaveBeenCalledWith({
        links: [{ label: "", type: "url", target: "" }],
      });
    });

    it("appends to existing links", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        links: [{ label: "First", type: "url", target: "https://a.com" }],
      });
      await user.click(screen.getByRole("button", { name: /Add Link/i }));
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as {
        links: unknown[];
      };
      expect(lastCall.links).toHaveLength(2);
    });
  });

  describe("rendering existing links", () => {
    it("shows the label input for each link", () => {
      setup({
        links: [{ label: "My Link", type: "url", target: "https://example.com" }],
      });
      expect(screen.getByDisplayValue("My Link")).toBeInTheDocument();
    });

    it("shows the target input for url-type links", () => {
      setup({
        links: [{ label: "A", type: "url", target: "https://example.com" }],
      });
      expect(screen.getByDisplayValue("https://example.com")).toBeInTheDocument();
    });

    it("shows whatsapp placeholder for whatsapp-type links", () => {
      setup({
        links: [{ label: "WA", type: "whatsapp", target: "" }],
      });
      expect(screen.getByPlaceholderText("+1234567890")).toBeInTheDocument();
    });
  });

  describe("removing a link", () => {
    it("calls onContentChange with the link removed when trash button is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        links: [{ label: "Remove Me", type: "url", target: "" }],
      });
      // The trash button is a ghost icon button inside the link row — it has an
      // SVG child and sits next to the label input. It is the only ghost/icon
      // button that is NOT the Add Link button (which is "outline" variant).
      const buttons = screen.getAllByRole("button");
      // Add Link is the first button; the trash is the second
      await user.click(buttons[1]!);
      expect(onContentChange).toHaveBeenCalledWith({ links: [] });
    });
  });

  describe("updating link fields", () => {
    it("calls onContentChange with updated label when label input changes", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        links: [{ label: "", type: "url", target: "" }],
      });
      await user.type(screen.getByPlaceholderText("Button label"), "Z");
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as {
        links: Array<{ label: string }>;
      };
      expect(lastCall.links[0]?.label).toContain("Z");
    });

    it("calls onContentChange with updated target when target input changes", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        links: [{ label: "Go", type: "url", target: "" }],
      });
      await user.type(
        screen.getByPlaceholderText("https://example.com or /page-slug"),
        "X",
      );
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as {
        links: Array<{ target: string }>;
      };
      expect(lastCall.links[0]?.target).toContain("X");
    });
  });

  describe("scroll-to-section links", () => {
    it("shows a section selector dropdown for scroll-type links when sections are provided", () => {
      setup(
        {
          links: [{ label: "Go", type: "scroll", target: "" }],
        },
        [{ id: "sec-1", label: "About" }],
      );
      // The section selector is a combobox
      expect(screen.getAllByRole("combobox").length).toBeGreaterThan(0);
    });

    it("shows the empty page/section select state for scroll-type links when no sections are provided", async () => {
      const user = userEvent.setup();
      setup({
        links: [{ label: "Go", type: "scroll", target: "" }],
      });
      const comboboxes = screen.getAllByRole("combobox");
      // The second combobox is the page/section target select.
      await user.click(comboboxes[1]!);
      expect(
        await screen.findByText("No pages or sections"),
      ).toBeInTheDocument();
    });
  });
});
