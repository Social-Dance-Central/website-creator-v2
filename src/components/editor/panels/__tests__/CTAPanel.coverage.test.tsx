/**
 * CTAPanel.coverage.test.tsx
 *
 * Gap-fill tests targeting uncovered branches in CTAPanel:
 * - LinkTargetField (via ButtonConfigEditor): scroll-to-section renders a Select with sections list
 * - LinkTargetField (via ButtonConfigEditor): scroll-to-section with empty sections list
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
import { render, screen, waitFor, within, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CTAPanel } from "../CTAPanel";
import { EditorLanguageProvider, useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { createEditorStore } from "@/store";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

/** Test-only trigger that switches the shared EditorLanguageContext to a
 * non-default language, so a sibling component's `setT` exercises its
 * translations-write branch. */
function LanguageSwitcher() {
  const { setLanguage } = useEditorLanguage();
  return (
    <button type="button" onClick={() => { setLanguage("es"); }}>
      Switch to ES
    </button>
  );
}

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
  describe("LinkTargetField — scroll-to-section (main CTA)", () => {
    it("renders a combobox (select) when main_cta_type is scroll-to-section", () => {
      renderPanel(
        makePage({
          main_cta_type: "scroll-to-section",
          sections: [
            { id: "s1", label: "About", show: true, type: "about", sort_order: 0, layout: "card", content: {}, navigation_mode: "menu" },
          ] as Page["sections"],
        }),
      );
      // LinkTargetField renders a Select (combobox) for scroll-to-section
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
            { id: "s2", label: "Gallery", show: true, type: "enhanced_gallery", sort_order: 0, layout: "card", content: {}, navigation_mode: "menu" },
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
      // +1234567890 placeholder appears for whatsapp via LinkTargetField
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
        await screen.findByTestId("image-upload-Background image"),
      ).toBeInTheDocument();
    });
  });

  describe("bottom CTA — 'Show on all pages' only appears when the CTA is on", () => {
    it("is hidden when show_bottom_cta is false", () => {
      renderPanel(makePage({ show_bottom_cta: false }));
      const block = screen.getByTestId("cta-bottom");
      expect(within(block).queryByText("Show on all pages")).not.toBeInTheDocument();
    });

    it("is shown and toggles bottom_cta_all_pages when show_bottom_cta is true", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ show_bottom_cta: true }));
      const block = screen.getByTestId("cta-bottom");
      await user.click(within(block).getByRole("switch", { name: "Show on all pages" }));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ bottom_cta_all_pages: true }),
      );
    });
  });

  describe("floating CTA — 'Show on all pages' only appears when the CTA is on", () => {
    it("is hidden when show_floating_cta is false", () => {
      renderPanel(makePage({ show_floating_cta: false }));
      const block = screen.getByTestId("cta-floating");
      expect(within(block).queryByText("Show on all pages")).not.toBeInTheDocument();
    });

    it("is shown and toggles floating_cta_all_pages when show_floating_cta is true", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ show_floating_cta: true }));
      const block = screen.getByTestId("cta-floating");
      await user.click(within(block).getByRole("switch", { name: "Show on all pages" }));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ floating_cta_all_pages: true }),
      );
    });
  });

  describe("floating CTA — 'Show as a social network icon'", () => {
    const SWITCH = "Show as a social network icon";

    it("is hidden while the floating CTA is off", () => {
      renderPanel(makePage({ show_floating_cta: false }));
      const block = screen.getByTestId("cta-floating");
      expect(within(block).queryByRole("switch", { name: SWITCH })).not.toBeInTheDocument();
    });

    it("is off by default and writes floating_cta_social_icon when turned on", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(
        makePage({ show_floating_cta: true, floating_cta_type: "whatsapp", floating_cta_target: "+34 600 000 000" }),
      );
      const toggle = within(screen.getByTestId("cta-floating")).getByRole("switch", { name: SWITCH });
      expect(toggle).not.toBeChecked();
      await user.click(toggle);
      expect(updatePage).toHaveBeenCalledWith({ floating_cta_social_icon: true });
    });

    it("names the network of the floating button's own link", () => {
      renderPanel(
        makePage({
          show_floating_cta: true,
          floating_cta_social_icon: true,
          floating_cta_type: "whatsapp",
          floating_cta_target: "+34 600 000 000",
          main_cta_target: "https://example.com/tickets",
        }),
      );
      const toggle = within(screen.getByTestId("cta-floating")).getByRole("switch", { name: SWITCH });
      expect(toggle).toBeChecked();
      expect(toggle).toHaveAccessibleDescription(/Shows the WhatsApp icon/);
    });

    it("follows the main button's link when the floating button has none of its own", () => {
      renderPanel(
        makePage({
          show_floating_cta: true,
          floating_cta_social_icon: true,
          main_cta_type: "url",
          main_cta_target: "https://instagram.com/aurorafest",
        }),
      );
      const toggle = within(screen.getByTestId("cta-floating")).getByRole("switch", { name: SWITCH });
      expect(toggle).toHaveAccessibleDescription(/Shows the Instagram icon/);
    });

    it("says the button keeps its label when the link is not a network", () => {
      renderPanel(
        makePage({
          show_floating_cta: true,
          floating_cta_social_icon: true,
          floating_cta_type: "url",
          floating_cta_target: "https://example.com/tickets",
        }),
      );
      const toggle = within(screen.getByTestId("cta-floating")).getByRole("switch", { name: SWITCH });
      expect(toggle).toHaveAccessibleDescription(/so the button keeps its label/);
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
      // Bottom CTA now renders via the shared ButtonConfigEditor, id-prefixed
      // "cta-bottom_cta" (shares the "e.g., Register Now" placeholder with
      // Main CTA, so target it by id instead).
      await waitFor(() => {
        expect(document.getElementById("cta-bottom_cta-label")).toBeInTheDocument();
      });
    });
  });

  describe("floating CTA label field", () => {
    it("renders the floating CTA label input when floating CTA is shown", async () => {
      const user = userEvent.setup();
      renderPanel(
        makePage({ show_floating_cta: true, floating_cta_label: "" }),
      );
      await user.click(screen.getByText("Floating CTA Button"));
      // Floating CTA now renders via the shared ButtonConfigEditor, id-prefixed
      // "cta-floating_cta" (shares the "e.g., Register Now" placeholder with
      // Main/Bottom CTA, so target it by id instead).
      await waitFor(() => {
        expect(document.getElementById("cta-floating_cta-label")).toBeInTheDocument();
      });
    });
  });

  // C8 regression: setT's non-default-language branch used to derive the whole
  // `translations` blob from the `page` render-prop snapshot and write it back,
  // reverting any translation edit made by another surface since that render.
  describe("C8 regression — non-default-language stale-snapshot writes", () => {
    it("does not revert a concurrent translation edit when a sibling translated field is written", async () => {
      const user = userEvent.setup();
      const store = createEditorStore();
      store.getState().setPage(
        makePage({
          show_bottom_cta: true,
          bottom_cta_heading: "Base heading",
          bottom_cta_description: "Base description",
        }),
      );
      const rendered = store.getState().page as Page;

      render(
        <EditorLanguageProvider>
          <LanguageSwitcher />
          <CTAPanel page={rendered} storeApi={store} />
        </EditorLanguageProvider>,
      );

      await user.click(screen.getByRole("button", { name: "Switch to ES" }));

      // Another surface writes a DIFFERENT translated field for the same
      // language after this component rendered — simulating a concurrent edit.
      act(() => {
        store.getState().updatePage({
          translations: { es: { bottom_cta_description: "Concurrent ES description" } },
        });
      });

      // Now edit the heading field while still on the non-default language,
      // using the (still stale) `rendered` page prop captured at render time.
      await user.type(screen.getByPlaceholderText("Ready to Join?"), "!");

      const page = store.getState().page as Page;
      // The concurrent edit to the sibling translation key survives …
      expect(page.translations?.es?.bottom_cta_description).toBe("Concurrent ES description");
      // … and this field's edit was applied on top of the LIVE translations,
      // not written from the stale render snapshot.
      expect(page.translations?.es?.bottom_cta_heading).toContain("!");
    });
  });
});
