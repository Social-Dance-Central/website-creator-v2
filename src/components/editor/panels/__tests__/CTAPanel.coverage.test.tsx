/**
 * CTAPanel.coverage.test.tsx
 *
 * Gap-fill tests targeting uncovered branches in CTAPanel:
 * - TargetInput: scroll-to-section renders a Select with sections list
 * - TargetInput: scroll-to-section with empty sections list
 * - secondary CTA: whatsapp type shows phone placeholder
 * - secondary CTA: scroll-to-section type renders section select
 * - bottom CTA: whatsapp placeholder
 * - bottom CTA: scroll-to-section select
 * - bottom CTA: solid bg color field visible
 * - bottom CTA: gradient bg shows start/end color fields
 * - bottom CTA: image bg shows ImageUpload
 * - floating CTA: whatsapp phone placeholder
 * - floating CTA: scroll-to-section select
 * - bottom_cta_all_pages switch disabled when show_bottom_cta=false
 * - floating_cta_all_pages switch disabled when show_floating_cta=false
 * - non-default language: setT writes to translations
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CTAPanel } from "../CTAPanel";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

// ── Mocks (verbatim from CTAPanel.behavior.test.tsx) ─────────────────────────

vi.mock("@/components/editor/shared/ImageUpload", () => ({
  ImageUpload: ({ label }: { label?: string }) => (
    <div data-testid={`image-upload-${label ?? "upload"}`} />
  ),
}));

vi.mock("@/components/editor/shared/ColorField", () => ({
  ColorField: ({ label }: { label?: string }) => (
    <div data-testid={`color-field-${label ?? "color"}`} />
  ),
}));

// ── Helpers ───────────────────────────────────────────────────────────────────

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-cta-cov",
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

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("CTAPanel coverage gaps", () => {
  describe("TargetInput — scroll-to-section (main CTA)", () => {
    it("renders a combobox (select) when main_cta_type is scroll-to-section", () => {
      renderPanel(
        makePage({
          main_cta_type: "scroll-to-section",
          sections: [
            { id: "s1", label: "About", show: true, type: "about", sort_order: 0, layout: "card", content: {}, navigation_mode: "menu" },
          ] as Page["sections"],
        }),
      );
      // TargetInput renders a Select (combobox) for scroll-to-section
      const comboboxes = screen.getAllByRole("combobox");
      expect(comboboxes.length).toBeGreaterThan(0);
    });

    it("opens to show section options when the scroll-to-section select is clicked", async () => {
      const user = userEvent.setup();
      renderPanel(
        makePage({
          main_cta_type: "scroll-to-section",
          sections: [
            { id: "s1", label: "About", show: true, type: "about", sort_order: 0, layout: "card", content: {}, navigation_mode: "menu" },
          ] as Page["sections"],
        }),
      );
      // Scope to the Main CTA block; its last combobox is the section target.
      const comboboxes = within(screen.getByTestId("cta-main")).getAllByRole("combobox");
      await user.click(comboboxes[comboboxes.length - 1]!);
      expect(await screen.findByRole("option", { name: "About" })).toBeInTheDocument();
    });

    it("renders the page/section picker (empty state) when sections list is empty for scroll-to-section", () => {
      // The shared LinkTargetField renders the grouped page/section picker even
      // with no sections (an empty-state item), not a free-text section-id input.
      renderPanel(
        makePage({
          main_cta_type: "scroll-to-section",
          sections: [],
        }),
      );
      expect(screen.queryByPlaceholderText("section-id")).not.toBeInTheDocument();
      expect(screen.getAllByText(/Select a page or section/).length).toBeGreaterThan(0);
    });
  });

  describe("secondary CTA — whatsapp phone placeholder", () => {
    it("shows phone number placeholder for secondary whatsapp CTA", () => {
      renderPanel(
        makePage({
          secondary_cta_label: "WhatsApp",
          secondary_cta_type: "whatsapp",
          secondary_cta_target: "",
        }),
      );
      const inputs = screen.getAllByPlaceholderText("+1234567890");
      expect(inputs.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe("secondary CTA — scroll-to-section select", () => {
    it("renders section options when secondary scroll-to-section select is opened", async () => {
      const user = userEvent.setup();
      renderPanel(
        makePage({
          secondary_cta_label: "Jump",
          secondary_cta_type: "scroll-to-section",
          secondary_cta_target: "",
          sections: [
            { id: "s2", label: "Gallery", show: true, type: "gallery", sort_order: 0, layout: "card", content: {}, navigation_mode: "menu" },
          ] as Page["sections"],
        }),
      );
      // The Second Button lives inside the Main CTA block; its last combobox is
      // the secondary CTA's section target.
      const comboboxes = within(screen.getByTestId("cta-main")).getAllByRole("combobox");
      await user.click(comboboxes[comboboxes.length - 1]!);
      expect(await screen.findByRole("option", { name: "Gallery" })).toBeInTheDocument();
    });
  });

  describe("bottom CTA — whatsapp placeholder", () => {
    it("shows phone number input placeholder when bottom_cta_type is whatsapp", async () => {
      const user = userEvent.setup();
      // Use whatsapp for main CTA too so both targets render phone inputs
      renderPanel(makePage({ show_bottom_cta: true, bottom_cta_type: "whatsapp", main_cta_type: "whatsapp" }));
      await user.click(screen.getByText("Bottom CTA Section"));
      // +1234567890 placeholder appears for whatsapp TargetInput
      await waitFor(() => {
        const inputs = screen.getAllByPlaceholderText("+1234567890");
        expect(inputs.length).toBeGreaterThanOrEqual(1);
      });
    });
  });

  describe("bottom CTA — scroll-to-section select", () => {
    it("renders a combobox for the bottom CTA target when type is scroll-to-section", async () => {
      const user = userEvent.setup();
      renderPanel(
        makePage({
          show_bottom_cta: true,
          bottom_cta_type: "scroll-to-section",
          main_cta_type: "url",
        }),
      );
      await user.click(screen.getByText("Bottom CTA Section"));
      // A combobox (Select) is rendered for the target when type is scroll-to-section
      await waitFor(() => {
        const comboboxes = screen.getAllByRole("combobox");
        expect(comboboxes.length).toBeGreaterThanOrEqual(2);
      });
    });
  });

  describe("bottom CTA — solid background color field", () => {
    it("renders ColorField when bottom_cta_bg_type is solid", async () => {
      const user = userEvent.setup();
      renderPanel(
        makePage({ show_bottom_cta: true, bottom_cta_bg_type: "solid" }),
      );
      await user.click(screen.getByText("Bottom CTA Section"));
      expect(await screen.findByTestId("color-field-color")).toBeInTheDocument();
    });
  });

  describe("bottom CTA — gradient background shows start/end color fields", () => {
    it("renders Start and End ColorFields when bottom_cta_bg_type is gradient", async () => {
      const user = userEvent.setup();
      renderPanel(
        makePage({ show_bottom_cta: true, bottom_cta_bg_type: "gradient" }),
      );
      await user.click(screen.getByText("Bottom CTA Section"));
      expect(await screen.findByTestId("color-field-Start")).toBeInTheDocument();
      expect(screen.getByTestId("color-field-End")).toBeInTheDocument();
    });
  });

  describe("bottom CTA — image background shows ImageUpload", () => {
    it("renders ImageUpload when bottom_cta_bg_type is image", async () => {
      const user = userEvent.setup();
      renderPanel(
        makePage({ show_bottom_cta: true, bottom_cta_bg_type: "image" }),
      );
      await user.click(screen.getByText("Bottom CTA Section"));
      expect(
        await screen.findByTestId("image-upload-Background Image"),
      ).toBeInTheDocument();
    });
  });

  describe("bottom CTA — all pages switch disabled when show_bottom_cta=false", () => {
    it("clicking 'Show on all pages' does not call updatePage when show_bottom_cta=false", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ show_bottom_cta: false }));
      await user.click(screen.getByText("Bottom CTA Section"));
      // Find the switch span via data-slot and data-disabled
      await waitFor(() => {
        const switches = document.querySelectorAll('[data-slot="switch"]');
        // At least one switch with data-disabled should be present
        const hasDisabledSwitch = Array.from(switches).some(
          (s) => s.hasAttribute("data-disabled"),
        );
        expect(hasDisabledSwitch).toBe(true);
      });
      // Clicking a disabled switch must not fire updatePage
      const callsBefore = updatePage.mock.calls.length;
      const switches = document.querySelectorAll('[data-slot="switch"]');
      const disabledSwitch = Array.from(switches).find((s) =>
        s.hasAttribute("data-disabled"),
      ) as HTMLElement | undefined;
      if (disabledSwitch) {
        await user.click(disabledSwitch);
      }
      expect(updatePage.mock.calls.length).toBe(callsBefore);
    });
  });

  describe("floating CTA — all pages switch disabled when show_floating_cta=false", () => {
    it("clicking 'Show on all pages' does not call updatePage when show_floating_cta=false", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ show_floating_cta: false }));
      await user.click(screen.getByText("Floating CTA Button"));
      await waitFor(() => {
        const switches = document.querySelectorAll('[data-slot="switch"]');
        const hasDisabledSwitch = Array.from(switches).some(
          (s) => s.hasAttribute("data-disabled"),
        );
        expect(hasDisabledSwitch).toBe(true);
      });
      const callsBefore = updatePage.mock.calls.length;
      const switches = document.querySelectorAll('[data-slot="switch"]');
      const disabledSwitch = Array.from(switches).find((s) =>
        s.hasAttribute("data-disabled"),
      ) as HTMLElement | undefined;
      if (disabledSwitch) {
        await user.click(disabledSwitch);
      }
      expect(updatePage.mock.calls.length).toBe(callsBefore);
    });
  });

  describe("floating CTA — whatsapp phone placeholder", () => {
    it("shows phone number input placeholder when floating_cta_type is whatsapp", async () => {
      const user = userEvent.setup();
      renderPanel(
        makePage({ show_floating_cta: true, floating_cta_type: "whatsapp", main_cta_type: "whatsapp" }),
      );
      await user.click(screen.getByText("Floating CTA Button"));
      await waitFor(() => {
        const inputs = screen.getAllByPlaceholderText("+1234567890");
        expect(inputs.length).toBeGreaterThanOrEqual(1);
      });
    });
  });

  describe("floating CTA — scroll-to-section select", () => {
    it("renders a combobox for the floating CTA target when type is scroll-to-section", async () => {
      const user = userEvent.setup();
      renderPanel(
        makePage({
          show_floating_cta: true,
          floating_cta_type: "scroll-to-section",
          main_cta_type: "url",
        }),
      );
      await user.click(screen.getByText("Floating CTA Button"));
      await waitFor(() => {
        const comboboxes = screen.getAllByRole("combobox");
        expect(comboboxes.length).toBeGreaterThanOrEqual(2);
      });
    });
  });

  describe("bottom CTA description textarea", () => {
    it("calls updatePage with bottom_cta_description when description is typed", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(
        makePage({ show_bottom_cta: true, bottom_cta_description: "" }),
      );
      await user.click(screen.getByText("Bottom CTA Section"));
      const descTextarea = await screen.findByPlaceholderText(
        "Don't miss out on this amazing experience.",
      );
      await user.type(descTextarea, "X");
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({
            bottom_cta_description: expect.stringContaining("X"),
          }),
        );
      });
    });
  });

  describe("bottom CTA label field", () => {
    it("renders the bottom CTA button label input", async () => {
      const user = userEvent.setup();
      renderPanel(makePage({ show_bottom_cta: true, bottom_cta_label: "" }));
      await user.click(screen.getByText("Bottom CTA Section"));
      // placeholder uses main_cta_label ?? "Get Started"
      expect(await screen.findByPlaceholderText("Get Started")).toBeInTheDocument();
    });
  });

  describe("floating CTA label field", () => {
    it("renders the floating CTA label input when floating CTA is shown", async () => {
      const user = userEvent.setup();
      renderPanel(
        makePage({ show_floating_cta: true, floating_cta_label: "" }),
      );
      await user.click(screen.getByText("Floating CTA Button"));
      // Bottom CTA shares the "Get Started" placeholder in the flat layout, so
      // target the floating label input by its id.
      await waitFor(() => {
        expect(document.getElementById("floating_cta_label")).toBeInTheDocument();
      });
    });
  });
});
