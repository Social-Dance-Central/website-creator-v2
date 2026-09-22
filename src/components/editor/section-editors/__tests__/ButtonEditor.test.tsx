/**
 * ButtonEditor tests.
 *
 * Pure UI component — no mocks needed.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ButtonEditor from "../ButtonEditor";

// ── Helpers ────────────────────────────────────────────────────────────────

function setup(content: Record<string, unknown> = {}, sections?: { id: string; label: string }[]) {
  const onContentChange = vi.fn();
  render(
    <ButtonEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
      sections={sections}
    />,
  );
  return { onContentChange };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("ButtonEditor", () => {
  describe("rendering", () => {
    it("renders the Button Label input", () => {
      setup();
      expect(screen.getByLabelText("Button label")).toBeInTheDocument();
    });

    it("renders the current button label value", () => {
      setup({ buttonLabel: "Register Now" });
      expect(screen.getByDisplayValue("Register Now")).toBeInTheDocument();
    });

    it("renders the Action select", () => {
      setup();
      expect(screen.getByText("Action")).toBeInTheDocument();
    });

    it("renders Alignment radio group with Left, Center, Right options", () => {
      setup();
      // base-ui RadioGroup renders role="radio" elements with aria-labelledby
      const radios = screen.getAllByRole("radio");
      // Alignment labels appear as visible text in the DOM
      expect(screen.getAllByText("Left").length).toBeGreaterThan(0);
      expect(screen.getAllByText("Center").length).toBeGreaterThan(0);
      expect(screen.getAllByText("Right").length).toBeGreaterThan(0);
      // Sanity: at least 6 radios (3 alignment + 3 style)
      expect(radios.length).toBeGreaterThanOrEqual(6);
    });

    it("renders Button Style radio group with Page default, Solid, Outline, Secondary, Gradient options", () => {
      setup();
      expect(screen.getAllByText("Page default").length).toBeGreaterThan(0);
      expect(screen.getAllByText("Solid").length).toBeGreaterThan(0);
      expect(screen.getAllByText("Outline").length).toBeGreaterThan(0);
      expect(screen.getAllByText("Secondary").length).toBeGreaterThan(0);
      expect(screen.getAllByText("Gradient").length).toBeGreaterThan(0);
    });

    it("renders the Subtitle textarea", () => {
      setup();
      expect(screen.getByLabelText("Subtitle (optional)")).toBeInTheDocument();
    });

    it("defaults to url button type — shows the URL target placeholder", () => {
      setup();
      expect(
        screen.getByPlaceholderText("https://example.com or /page-slug"),
      ).toBeInTheDocument();
    });
  });

  describe("button label editing", () => {
    it("calls onContentChange with updated buttonLabel when typed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ buttonLabel: "" });
      await user.type(screen.getByPlaceholderText("e.g., Register Now"), "Buy Now");
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ buttonLabel: expect.stringContaining("B") }),
      );
    });
  });

  describe("action type — whatsapp", () => {
    it("shows the WhatsApp placeholder when buttonType is whatsapp", () => {
      setup({ buttonType: "whatsapp" });
      expect(screen.getByPlaceholderText("+1234567890")).toBeInTheDocument();
    });

    it("shows phone number placeholder when buttonType is whatsapp", () => {
      setup({ buttonType: "whatsapp" });
      expect(screen.getByPlaceholderText("+1234567890")).toBeInTheDocument();
    });

    it("shows country code hint when buttonType is whatsapp", () => {
      setup({ buttonType: "whatsapp" });
      expect(screen.getByText("Include country code")).toBeInTheDocument();
    });
  });

  describe("action type — url", () => {
    it("shows URL placeholder when buttonType is url", () => {
      setup({ buttonType: "url" });
      expect(
        screen.getByPlaceholderText("https://example.com or /page-slug"),
      ).toBeInTheDocument();
    });

    it("calls onContentChange with updated buttonTarget when URL is typed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ buttonType: "url", buttonTarget: "" });
      await user.type(
        screen.getByPlaceholderText("https://example.com or /page-slug"),
        "https://test.com",
      );
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ buttonTarget: expect.stringContaining("h") }),
      );
    });
  });

  describe("action type — scroll-to-section with sections", () => {
    it("shows a section selector (combobox) when buttonType is scroll-to-section and sections are provided", () => {
      setup(
        { buttonType: "scroll-to-section" },
        [{ id: "sec-1", label: "About Us" }],
      );
      // When scroll-to-section + sections, a Select replaces the plain input; the Action
      // Type select is already a combobox, and the target section select adds a second.
      expect(screen.getAllByRole("combobox").length).toBeGreaterThanOrEqual(2);
    });

    it("shows the empty page/section select state when buttonType is scroll-to-section but no sections provided", async () => {
      const user = userEvent.setup();
      setup({ buttonType: "scroll-to-section" });
      const comboboxes = screen.getAllByRole("combobox");
      await user.click(comboboxes[comboboxes.length - 1]!);
      expect(await screen.findByText("No pages or sections")).toBeInTheDocument();
    });
  });

  describe("alignment selection", () => {
    it("calls onContentChange with buttonAlignment=left when Left label is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ buttonAlignment: "center" });
      // Click the visible label text — base-ui hides the actual <input> with aria-hidden
      const leftLabels = screen.getAllByText("Left");
      await user.click(leftLabels[0]!);
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ buttonAlignment: "left" }),
      );
    });
  });

  describe("button style selection", () => {
    it("calls onContentChange with buttonStyle=outline when Outline label is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ buttonStyle: "solid" });
      const outlineLabels = screen.getAllByText("Outline");
      await user.click(outlineLabels[0]!);
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ buttonStyle: "outline" }),
      );
    });

    it("shows Page default selected when no buttonStyle is set", () => {
      setup();
      expect(screen.getByRole("radio", { name: "Page default" })).toBeChecked();
    });

    it("shows Solid selected for a stored buttonStyle=solid value", () => {
      setup({ buttonStyle: "solid" });
      expect(screen.getByRole("radio", { name: "Solid" })).toBeChecked();
    });

    it("clears buttonStyle (explicit undefined) when Page default is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ buttonStyle: "outline" });
      await user.click(screen.getByText("Page default"));
      // The clear must arrive as a PRESENT key with value undefined so the
      // store drops the field (button falls back to the page's global style).
      const call = onContentChange.mock.calls.find((c) =>
        Object.keys(c[0] as object).includes("buttonStyle"),
      );
      expect(call).toBeDefined();
      expect((call![0] as Record<string, unknown>).buttonStyle).toBeUndefined();
    });
  });

  describe("subtitle editing", () => {
    it("calls onContentChange with updated buttonSubtitle when typed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ buttonSubtitle: "" });
      await user.type(
        screen.getByPlaceholderText("e.g., Ready to get started?"),
        "Sign up today",
      );
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ buttonSubtitle: expect.stringContaining("S") }),
      );
    });
  });
});
