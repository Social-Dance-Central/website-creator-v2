/**
 * CTAPanel behavior tests.
 *
 * Tests store updates and conditional rendering.
 * Accessibility tests live in CTAPanel.a11y.test.tsx — this file does NOT
 * touch that file.
 *
 * Mocks: ImageUpload, ColorField (avoids upload/color picker side-effects).
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CTAPanel } from "../CTAPanel";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("@/components/editor/shared/ImageUpload", () => ({
  ImageUpload: () => <div data-testid="image-upload" />,
}));

vi.mock("@/components/editor/shared/ColorField", () => ({
  ColorField: ({ label }: { label?: string }) => (
    <div data-testid={`color-field-${label ?? "color"}`} />
  ),
}));

// ── Helpers ────────────────────────────────────────────────────────────────

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Test Page",
    sections: [],
    show_hero_buttons: true,
    show_bottom_cta: true,
    show_floating_cta: false,
    main_cta_type: "url",
    ...overrides,
  } as unknown as Page;
}

function makeStore(updatePage = vi.fn()): EditorStoreApi {
  return {
    getState: () => ({ updatePage }),
  } as unknown as EditorStoreApi;
}

function renderPanel(page: Page = makePage(), updatePage = vi.fn()) {
  const storeApi = makeStore(updatePage);
  render(
    <EditorLanguageProvider>
      <CTAPanel page={page} storeApi={storeApi} />
    </EditorLanguageProvider>,
  );
  return { updatePage };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("CTAPanel behavior", () => {
  describe("accordion structure", () => {
    it("renders Main CTA Button accordion item", () => {
      renderPanel();
      expect(screen.getByText("Main CTA Button")).toBeInTheDocument();
    });

    it("renders Bottom CTA Section accordion item", () => {
      renderPanel();
      expect(screen.getByText("Bottom CTA Section")).toBeInTheDocument();
    });

    it("renders Floating CTA Button accordion item", () => {
      renderPanel();
      expect(screen.getByText("Floating CTA Button")).toBeInTheDocument();
    });
  });

  describe("show hero buttons toggle", () => {
    it("renders the Show hero buttons switch", () => {
      renderPanel();
      expect(screen.getByText("Show hero buttons")).toBeInTheDocument();
    });

    it("hides main CTA fields when show_hero_buttons is false", () => {
      renderPanel(makePage({ show_hero_buttons: false }));
      // Bottom CTA also renders via the shared ButtonConfigEditor (same
      // placeholder), so scope the query to the Main CTA block.
      expect(
        within(screen.getByTestId("cta-main")).queryByPlaceholderText(
          "e.g., Register Now",
        ),
      ).not.toBeInTheDocument();
    });

    it("calls updatePage with show_hero_buttons=false when toggled off", async () => {
      const { updatePage } = renderPanel(
        makePage({ show_hero_buttons: true }),
      );
      const heroSwitch = screen.getByRole("switch", {
        name: /Show hero buttons/i,
      });
      fireEvent.click(heroSwitch);
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ show_hero_buttons: false }),
        );
      });
    });
  });

  describe("main CTA fields", () => {
    it("renders Button Label input", () => {
      renderPanel();
      // Bottom CTA also renders via the shared ButtonConfigEditor (same
      // placeholder), so scope the query to the Main CTA block.
      expect(
        within(screen.getByTestId("cta-main")).getByPlaceholderText("e.g., Register Now"),
      ).toBeInTheDocument();
    });

    it("calls updatePage with updated main_cta_label when label input changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(
        makePage({ main_cta_label: "", show_hero_buttons: true }),
      );
      await user.type(
        within(screen.getByTestId("cta-main")).getByPlaceholderText("e.g., Register Now"),
        "Buy Now",
      );
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ main_cta_label: expect.stringContaining("B") }),
        );
      });
    });

    it("calls updatePage with main_cta_style when a per-button style is selected", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage());
      // Main + Bottom both render style radios in the flat layout; target Main by id.
      const radio = document.getElementById("cta-main_cta-style-outline");
      expect(radio).not.toBeNull();
      await user.click(radio!);
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ main_cta_style: "outline" }),
        );
      });
    });

    it("writes bottom_cta_style when a style is selected in the Bottom CTA section", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage());
      await user.click(screen.getByText("Bottom CTA Section"));
      // Several style radio groups can render at once; target the bottom one
      // via its idPrefix-scoped radio id.
      const radio = document.getElementById("cta-bottom_cta-style-outline");
      expect(radio).not.toBeNull();
      await user.click(radio!);
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ bottom_cta_style: "outline" }),
        );
      });
    });

    it("clears floating_cta_style (explicit undefined) when Page default is selected", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(
        makePage({ show_floating_cta: true, floating_cta_style: "gradient" }),
      );
      await user.click(screen.getByText("Floating CTA Button"));
      const radio = document.getElementById("cta-floating_cta-style-page-default");
      expect(radio).not.toBeNull();
      await user.click(radio!);
      await waitFor(() => {
        const call = updatePage.mock.calls.find((c) =>
          Object.keys(c[0] as object).includes("floating_cta_style"),
        );
        expect(call).toBeDefined();
        expect((call![0] as Record<string, unknown>).floating_cta_style).toBeUndefined();
      });
    });

    it("clears main_cta_style (explicit undefined) when Page default is selected", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ main_cta_style: "gradient" }));
      // Main + Bottom both render a "Page default" radio; target Main by id.
      const radio = document.getElementById("cta-main_cta-style-page-default");
      expect(radio).not.toBeNull();
      await user.click(radio!);
      // The key must be PRESENT with value undefined so the store drops the
      // field and the button falls back to the page's global button style.
      await waitFor(() => {
        const call = updatePage.mock.calls.find((c) =>
          Object.keys(c[0] as object).includes("main_cta_style"),
        );
        expect(call).toBeDefined();
        expect((call![0] as Record<string, unknown>).main_cta_style).toBeUndefined();
      });
    });

    it("shows Add button when no secondary CTA exists", () => {
      renderPanel(
        makePage({
          secondary_cta_label: undefined,
          secondary_cta_type: undefined,
          secondary_cta_target: undefined,
        }),
      );
      expect(
        screen.getByRole("button", { name: /Add button/i }),
      ).toBeInTheDocument();
    });

    it("calls updatePage with secondary_cta_type when Add button is clicked (2nd slot)", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(
        makePage({
          secondary_cta_label: undefined,
          secondary_cta_type: undefined,
        }),
      );
      await user.click(
        screen.getByRole("button", { name: /Add button/i }),
      );
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ secondary_cta_type: "url" }),
        );
      });
    });

    it("Add button seeds cta3 when a secondary CTA already exists (3rd slot)", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(
        makePage({ secondary_cta_label: "Learn More", secondary_cta_type: "url" }),
      );
      await user.click(screen.getByRole("button", { name: /Add button/i }));
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ cta3_type: "url", cta3_label: "" }),
        );
      });
    });

    it("shows Third + Fourth buttons and hides Add button at 4 CTAs", () => {
      renderPanel(
        makePage({
          secondary_cta_label: "B2",
          cta3_label: "B3",
          cta4_label: "B4",
        }),
      );
      expect(screen.getByText("Third Button")).toBeInTheDocument();
      expect(screen.getByText("Fourth Button")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /Add button/i }),
      ).not.toBeInTheDocument();
    });

    it("clears cta4 fields when its remove button clicked", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(
        makePage({
          secondary_cta_label: "B2",
          cta3_label: "B3",
          cta4_label: "B4",
          cta4_type: "url",
          cta4_target: "https://example.com",
        }),
      );
      await user.click(screen.getByRole("button", { name: /Remove fourth button/i }));
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({
            cta4_label: undefined,
            cta4_target: undefined,
            cta4_type: undefined,
          }),
        );
      });
    });

    it("shows Second Button fields when secondary CTA exists", () => {
      renderPanel(
        makePage({
          secondary_cta_label: "Learn More",
          secondary_cta_type: "url",
          secondary_cta_target: "",
        }),
      );
      expect(screen.getByText("Second Button")).toBeInTheDocument();
    });

    it("shows Remove second button icon when secondary CTA exists", () => {
      renderPanel(
        makePage({
          secondary_cta_label: "Learn More",
          secondary_cta_type: "url",
        }),
      );
      expect(
        screen.getByRole("button", { name: /Remove second button/i }),
      ).toBeInTheDocument();
    });

    it("calls updatePage to clear secondary CTA when remove button clicked", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(
        makePage({
          secondary_cta_label: "Learn More",
          secondary_cta_type: "url",
          secondary_cta_target: "",
        }),
      );
      await user.click(
        screen.getByRole("button", { name: /Remove second button/i }),
      );
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({
            secondary_cta_label: undefined,
            secondary_cta_target: undefined,
            secondary_cta_type: undefined,
          }),
        );
      });
    });
  });

  describe("bottom CTA", () => {
    it("renders Show Bottom CTA switch", async () => {
      const user = userEvent.setup();
      renderPanel();
      await user.click(screen.getByText("Bottom CTA Section"));
      expect(
        await screen.findByRole("switch", { name: /Show Bottom CTA/i }),
      ).toBeInTheDocument();
    });

    it("shows Bottom CTA fields when show_bottom_cta is true", async () => {
      const user = userEvent.setup();
      renderPanel(makePage({ show_bottom_cta: true }));
      await user.click(screen.getByText("Bottom CTA Section"));
      expect(
        await screen.findByPlaceholderText("Ready to Join?"),
      ).toBeInTheDocument();
    });

    it("hides Bottom CTA fields when show_bottom_cta is false", async () => {
      const user = userEvent.setup();
      renderPanel(makePage({ show_bottom_cta: false }));
      await user.click(screen.getByText("Bottom CTA Section"));
      expect(
        screen.queryByPlaceholderText("Ready to Join?"),
      ).not.toBeInTheDocument();
    });
  });

  describe("floating CTA", () => {
    it("shows Floating CTA label field when show_floating_cta is true", async () => {
      const user = userEvent.setup();
      renderPanel(makePage({ show_floating_cta: true }));
      await user.click(screen.getByText("Floating CTA Button"));
      expect(
        await screen.findByText("Fixed button in bottom-right corner"),
      ).toBeInTheDocument();
    });

    it("hides floating CTA fields when show_floating_cta is false", async () => {
      const user = userEvent.setup();
      renderPanel(makePage({ show_floating_cta: false }));
      await user.click(screen.getByText("Floating CTA Button"));
      // The Floating CTA's ButtonConfigEditor (id-prefixed cta-floating_cta)
      // should not be rendered at all when the toggle is off.
      expect(document.getElementById("cta-floating_cta-label")).toBeNull();
    });
  });

  describe("action type — whatsapp placeholder", () => {
    it("shows phone number placeholder when main_cta_type is whatsapp", () => {
      renderPanel(makePage({ main_cta_type: "whatsapp" }));
      // Main CTA's own ButtonConfigEditor renders a phone-number input.
      expect(
        screen.getAllByPlaceholderText("+1234567890").length,
      ).toBeGreaterThanOrEqual(1);
    });
  });

  describe("bottom CTA interactions", () => {
    it("calls updatePage with show_bottom_cta=false when Bottom CTA switch is toggled off", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ show_bottom_cta: true }));
      await user.click(screen.getByText("Bottom CTA Section"));
      const bottomSwitch = await screen.findByRole("switch", { name: /Show Bottom CTA/i });
      fireEvent.click(bottomSwitch);
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ show_bottom_cta: false }),
        );
      });
    });

    it("calls updatePage when Bottom CTA heading is typed into", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ show_bottom_cta: true, bottom_cta_heading: "" }));
      await user.click(screen.getByText("Bottom CTA Section"));
      const headingInput = await screen.findByPlaceholderText("Ready to Join?");
      await user.type(headingInput, "Join Us");
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ bottom_cta_heading: expect.stringContaining("J") }),
        );
      });
    });
  });

  describe("floating CTA toggle", () => {
    it("calls updatePage with show_floating_cta=true when Floating CTA switch is toggled on", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ show_floating_cta: false }));
      await user.click(screen.getByText("Floating CTA Button"));
      // Find the Show Floating CTA switch
      const floatingSwitch = await screen.findByRole("switch", { name: /Show Floating CTA/i });
      fireEvent.click(floatingSwitch);
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ show_floating_cta: true }),
        );
      });
    });
  });

  describe("main CTA type selection", () => {
    it("renders Action selector for main CTA", () => {
      renderPanel();
      // Bottom CTA also renders an "Action" field via the shared
      // ButtonConfigEditor, so scope the query to the Main CTA block.
      expect(
        within(screen.getByTestId("cta-main")).getByText("Action"),
      ).toBeInTheDocument();
    });

    it("shows scroll section selector when main_cta_type is scroll", () => {
      renderPanel(makePage({ main_cta_type: "scroll", show_hero_buttons: true }));
      // Scroll type shows a select (combobox) for section target, in addition
      // to the type select.
      expect(screen.getAllByRole("combobox").length).toBeGreaterThanOrEqual(2);
    });
  });
});
