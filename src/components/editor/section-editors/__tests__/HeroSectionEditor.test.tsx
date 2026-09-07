/**
 * HeroSectionEditor tests.
 *
 * Mocks: RichTextEditor (imports heavy tiptap deps), ColorPickerPopover.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import HeroSectionEditor from "../HeroSectionEditor";

// Helper: open a closed accordion panel by clicking its trigger text
async function openAccordion(user: ReturnType<typeof userEvent.setup>, triggerText: string) {
  // eslint-disable-next-line security/detect-non-literal-regexp -- triggerText is a trusted test literal
  const trigger = screen.getByRole("button", { name: new RegExp(triggerText, "i") });
  await user.click(trigger);
}

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("@/components/editor/shared/RichTextEditor", () => ({
  RichTextEditor: ({ onChange }: { onChange: (v: string) => void }) => (
    <textarea data-testid="rich-text-editor" onChange={(e) => { onChange(e.target.value); }} />
  ),
}));

vi.mock("@/components/editor/shared/ColorPickerPopover", () => ({
  ColorPickerPopover: () => <div data-testid="color-picker-popover" />,
}));

// ── Helpers ────────────────────────────────────────────────────────────────

function setup(content: Record<string, unknown> = {}, sections?: { id: string; label: string }[]) {
  const onContentChange = vi.fn();
  render(
    <HeroSectionEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
      sections={sections}
    />,
  );
  return { onContentChange };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("HeroSectionEditor", () => {
  describe("rendering", () => {
    it("renders Layout Style and Height selects", () => {
      setup();
      expect(screen.getByText("Layout Style")).toBeInTheDocument();
      expect(screen.getByText("Height")).toBeInTheDocument();
    });

    it("renders Display Toggles accordion section", () => {
      setup();
      expect(screen.getByText("Display Toggles")).toBeInTheDocument();
    });

    it("renders Text Content accordion section", () => {
      setup();
      expect(screen.getByText("Text Content")).toBeInTheDocument();
    });

    it("renders Buttons accordion section", () => {
      setup();
      expect(screen.getByText("Buttons")).toBeInTheDocument();
    });

    it("renders Title input with existing value", () => {
      setup({ title: "My Hero Title" });
      expect(screen.getByDisplayValue("My Hero Title")).toBeInTheDocument();
    });

    it("renders Location input with existing value", () => {
      setup({ location_text: "Paris, France" });
      expect(screen.getByDisplayValue("Paris, France")).toBeInTheDocument();
    });
  });

  describe("ToggleRow subcomponent", () => {
    it("renders Show Logo switch after opening Display Toggles panel", async () => {
      const user = userEvent.setup();
      setup();
      await openAccordion(user, "Display Toggles");
      // base-ui Switch renders both a role="switch" span and an aria-hidden input
      // both labelled by the same id — use getAllByLabelText
      const logoElements = screen.getAllByLabelText("Show Logo");
      expect(logoElements.length).toBeGreaterThan(0);
    });

    it("calls onContentChange with show_hero_logo true when Show Logo switch is toggled", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ show_hero_logo: false });
      await openAccordion(user, "Display Toggles");
      const showLogoSwitch = screen.getByRole("switch", { name: /show logo/i });
      await user.click(showLogoSwitch);
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ show_hero_logo: true }),
      );
    });

    it("calls onContentChange with show_hero_title false when Show Title is toggled off", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ show_hero_title: true });
      await openAccordion(user, "Display Toggles");
      const showTitleSwitch = screen.getByRole("switch", { name: /show title/i });
      await user.click(showTitleSwitch);
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ show_hero_title: false }),
      );
    });

    it("calls onContentChange with show_hero_buttons when Show buttons is toggled", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ show_hero_buttons: true });
      await openAccordion(user, "Buttons");
      const showButtonsSwitch = screen.getByRole("switch", { name: /show buttons/i });
      await user.click(showButtonsSwitch);
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ show_hero_buttons: false }),
      );
    });
  });

  describe("title input", () => {
    it("calls onContentChange with updated title when typed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ title: "" });
      const titleInput = screen.getByPlaceholderText("Section hero title");
      await user.type(titleInput, "A");
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ title: expect.stringContaining("A") }),
      );
    });
  });

  describe("location input", () => {
    it("calls onContentChange with updated location_text when typed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ location_text: "" });
      const locationInput = screen.getByPlaceholderText("Barcelona, Spain");
      await user.type(locationInput, "B");
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ location_text: expect.stringContaining("B") }),
      );
    });
  });

  describe("date ISO conversion round-trip", () => {
    it("renders Start Date input as date type", () => {
      setup({ start_date: "2025-06-15T00:00:00.000Z" });
      const startDateInput = screen.getByLabelText("Start date");
      expect(startDateInput).toHaveAttribute("type", "date");
    });

    it("renders End Date input as date type", () => {
      setup({ end_date: "2025-07-20T00:00:00.000Z" });
      const endDateInput = screen.getByLabelText("End date");
      expect(endDateInput).toHaveAttribute("type", "date");
    });

    it("calls onContentChange with ISO string when start date is set", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ start_date: "" });
      const startDateInput = screen.getByLabelText("Start date");
      await user.type(startDateInput, "2025-08-01");
      // The component wraps value in new Date(...).toISOString()
      const calls = onContentChange.mock.calls;
      const dateCall = calls.find((c) => typeof c[0]?.start_date === "string");
      expect(dateCall).toBeDefined();
      expect(dateCall![0].start_date).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });
  });

  describe("CTA type branches — url (default)", () => {
    it("shows the url target input for url type", async () => {
      const user = userEvent.setup();
      setup({ show_hero_buttons: true, main_cta_type: "url" });
      await openAccordion(user, "Buttons");
      // Shared LinkTargetField uses one "Action" label + a url/page placeholder.
      expect(screen.getAllByPlaceholderText("https://example.com or /page-slug").length).toBeGreaterThan(0);
    });

    it("renders url input with the url/page placeholder", async () => {
      const user = userEvent.setup();
      setup({ show_hero_buttons: true, main_cta_type: "url" });
      await openAccordion(user, "Buttons");
      const inputs = screen.getAllByPlaceholderText("https://example.com or /page-slug");
      expect(inputs.length).toBeGreaterThan(0);
    });

    it("calls onContentChange with main_cta_target when url input is typed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ show_hero_buttons: true, main_cta_type: "url", main_cta_target: "" });
      await openAccordion(user, "Buttons");
      const urlInputs = screen.getAllByPlaceholderText("https://example.com or /page-slug");
      await user.type(urlInputs[0]!, "h");
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ main_cta_target: expect.stringContaining("h") }),
      );
    });
  });

  describe("CTA type branches — whatsapp", () => {
    it("shows the whatsapp hint for whatsapp type", async () => {
      const user = userEvent.setup();
      setup({ show_hero_buttons: true, main_cta_type: "whatsapp" });
      await openAccordion(user, "Buttons");
      // LinkTargetField shows a country-code hint instead of a per-field label.
      expect(screen.getAllByText("Include country code").length).toBeGreaterThan(0);
    });

    it("renders +1234567890 placeholder for whatsapp type", async () => {
      const user = userEvent.setup();
      setup({ show_hero_buttons: true, main_cta_type: "whatsapp" });
      await openAccordion(user, "Buttons");
      expect(screen.getByPlaceholderText("+1234567890")).toBeInTheDocument();
    });

    it("calls onContentChange with main_cta_target on whatsapp input change", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ show_hero_buttons: true, main_cta_type: "whatsapp", main_cta_target: "" });
      await openAccordion(user, "Buttons");
      await user.type(screen.getByPlaceholderText("+1234567890"), "1");
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ main_cta_target: expect.stringContaining("1") }),
      );
    });
  });

  describe("CTA type branches — scroll-to-section", () => {
    it("shows the page/section picker for scroll-to-section type", async () => {
      const user = userEvent.setup();
      setup({ show_hero_buttons: true, main_cta_type: "scroll-to-section" }, []);
      await openAccordion(user, "Buttons");
      // Shared LinkTargetField renders a grouped page/section picker (empty state here).
      expect(screen.getAllByText(/Select a page or section/).length).toBeGreaterThan(0);
    });

    it("renders a combobox for scroll-to-section with sections provided", async () => {
      const user = userEvent.setup();
      setup(
        { show_hero_buttons: true, main_cta_type: "scroll-to-section" },
        [{ id: "s2", label: "About" }],
      );
      await openAccordion(user, "Buttons");
      expect(screen.getAllByRole("combobox").length).toBeGreaterThanOrEqual(1);
    });
  });

  describe("secondary CTA — add/remove", () => {
    it("renders Add button when no secondary CTA is set", async () => {
      const user = userEvent.setup();
      setup({ show_hero_buttons: true });
      await openAccordion(user, "Buttons");
      expect(screen.getByRole("button", { name: /add button/i })).toBeInTheDocument();
    });

    it("calls onContentChange with secondary_cta_type=url when Add button is clicked (2nd slot)", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ show_hero_buttons: true });
      await openAccordion(user, "Buttons");
      await user.click(screen.getByRole("button", { name: /add button/i }));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ secondary_cta_type: "url", secondary_cta_label: "" }),
      );
    });

    it("Add button seeds cta3 when a secondary CTA already exists (3rd slot)", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        show_hero_buttons: true,
        secondary_cta_label: "Learn More",
        secondary_cta_type: "url",
      });
      await openAccordion(user, "Buttons");
      await user.click(screen.getByRole("button", { name: /add button/i }));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ cta3_type: "url", cta3_label: "" }),
      );
    });

    it("renders Third + Fourth buttons and hides Add button at 4 CTAs", async () => {
      const user = userEvent.setup();
      setup({
        show_hero_buttons: true,
        secondary_cta_label: "B2",
        cta3_label: "B3",
        cta4_label: "B4",
      });
      await openAccordion(user, "Buttons");
      expect(screen.getByText("Third Button")).toBeInTheDocument();
      expect(screen.getByText("Fourth Button")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /add button/i })).not.toBeInTheDocument();
    });

    it("clears cta4 fields when its remove button is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        show_hero_buttons: true,
        secondary_cta_label: "B2",
        cta3_label: "B3",
        cta4_label: "B4",
        cta4_type: "url",
        cta4_target: "https://example.com",
      });
      await openAccordion(user, "Buttons");
      await user.click(screen.getByRole("button", { name: /remove fourth button/i }));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ cta4_label: undefined, cta4_type: undefined, cta4_target: undefined }),
      );
    });

    it("renders Second Button section when secondary_cta_label is defined", async () => {
      const user = userEvent.setup();
      setup({ show_hero_buttons: true, secondary_cta_label: "Learn More", secondary_cta_type: "url" });
      await openAccordion(user, "Buttons");
      expect(screen.getByText("Second Button")).toBeInTheDocument();
    });

    it("renders Remove second button (trash icon) when secondary CTA exists", async () => {
      const user = userEvent.setup();
      setup({ show_hero_buttons: true, secondary_cta_label: "Learn More", secondary_cta_type: "url" });
      await openAccordion(user, "Buttons");
      expect(screen.getByRole("button", { name: /remove second button/i })).toBeInTheDocument();
    });

    it("calls onContentChange clearing secondary CTA when trash button is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        show_hero_buttons: true,
        secondary_cta_label: "Learn More",
        secondary_cta_type: "url",
        secondary_cta_target: "https://example.com",
      });
      await openAccordion(user, "Buttons");
      await user.click(screen.getByRole("button", { name: /remove second button/i }));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({
          secondary_cta_label: undefined,
          secondary_cta_type: undefined,
          secondary_cta_target: undefined,
        }),
      );
    });

    it("secondary CTA label input calls onContentChange when typed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        show_hero_buttons: true,
        secondary_cta_label: "",
        secondary_cta_type: "url",
      });
      await openAccordion(user, "Buttons");
      // Two ButtonConfigEditors render (main + secondary), each with the same
      // label placeholder; the secondary is the 2nd.
      const labelInputs = screen.getAllByPlaceholderText("e.g., Register Now");
      await user.type(labelInputs[1]!, "X");
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ secondary_cta_label: expect.stringContaining("X") }),
      );
    });
  });

  describe("main CTA label input", () => {
    it("calls onContentChange with updated main_cta_label when typed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ show_hero_buttons: true, main_cta_label: "" });
      await openAccordion(user, "Buttons");
      await user.type(screen.getByPlaceholderText("e.g., Register Now"), "G");
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ main_cta_label: expect.stringContaining("G") }),
      );
    });
  });
});
