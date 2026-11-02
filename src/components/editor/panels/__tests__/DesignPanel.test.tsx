/**
 * DesignPanel ("Branding" tab): the colour-preset flow (direct apply vs. confirm-before-overwrite,
 * cancel, reset), the group summaries derived from the page, and the Navbar / Footbar groups it
 * hosts. Runs against a real editor store so assertions are on the page the user would save.
 */
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useStore } from "zustand";
import { DesignPanel } from "../DesignPanel";
import { createEditorStore } from "@/store/editor-store";
import { COLOR_PRESETS } from "@/lib/editor/color-presets";
import type { Page } from "@/types";

const LIGHT = COLOR_PRESETS.find((p) => p.id === "light");
const DARK = COLOR_PRESETS.find((p) => p.id === "dark");
if (!LIGHT || !DARK) throw new Error("presets missing");

/** Mounts the panel bound to the live store page (so edits re-render it like the app does). */
function renderPanel(overrides: Partial<Page> = {}) {
  const store = createEditorStore();
  store.getState().setPage({ id: "page-1", owner_id: "o", title: "T", sections: [], ...overrides } as Page);
  function Bound() {
    const page = useStore(store, (s) => s.page);
    return page ? <DesignPanel page={page} storeApi={store} /> : null;
  }
  render(<Bound />);
  return { store, page: () => store.getState().page as Page };
}

describe("DesignPanel summaries", () => {
  it("summarises a default page", () => {
    renderPanel();
    expect(screen.getByText("No logo")).toBeInTheDocument();
    expect(screen.getByText("Sticky")).toBeInTheDocument();
    expect(screen.getByText("Solid · Large")).toBeInTheDocument();
    expect(screen.getByText("Large · shadow")).toBeInTheDocument();
    expect(screen.getByText("Solid")).toBeInTheDocument();
  });

  it("reflects logo, navbar, animation, card, button and footbar choices", () => {
    renderPanel({
      logo: "https://x.test/logo.png",
      nav_sticky: false,
      nav_layout: "centered",
      nav_show_cta: true,
      nav_show_progress: false,
      animation_style: "none",
      card_effect_style: "glow-soft",
      card_border_radius: "small",
      button_style: "outline",
      footer_bg_type: "gradient",
      footer_padding_y: "small",
    } as Partial<Page>);
    expect(screen.getByText("Logo set")).toBeInTheDocument();
    expect(screen.getByText("Static · Centered · CTA · no progress")).toBeInTheDocument();
    expect(screen.getByText("None")).toBeInTheDocument();
    expect(screen.getByText("Small · glow")).toBeInTheDocument();
    expect(screen.getByText("Outline")).toBeInTheDocument();
    expect(screen.getByText("Gradient · Small")).toBeInTheDocument();
  });

  it("shows the entrance animation and speed when animations are on, and legacy glow/shadow fallbacks", () => {
    renderPanel({ animation_style: "fast", section_animation_type: "zoom-in", card_glow_enabled: true } as Partial<Page>);
    expect(screen.getByText("Zoom In · fast")).toBeInTheDocument();
    expect(screen.getByText("Large · glow")).toBeInTheDocument();
  });

  it("reports no card effect when shadows are switched off", () => {
    renderPanel({ card_shadow_intensity: "none" } as Partial<Page>);
    expect(screen.getByText("Large · none")).toBeInTheDocument();
  });
});

describe("DesignPanel colour presets", () => {
  async function openPresets() {
    const user = userEvent.setup();
    await user.click(screen.getByText("Colour presets"));
    return user;
  }

  it("applies a preset straight away when no colour was customised", async () => {
    const { page } = renderPanel();
    const user = await openPresets();
    await user.click(screen.getByRole("button", { name: DARK.name }));
    expect(screen.queryByText(/Apply the .* preset\?/)).not.toBeInTheDocument();
    expect(page().color_primary).toBe(DARK.colors.color_primary);
    expect(page().color_background).toBe(DARK.colors.color_background);
  });

  it("asks before overwriting a customised colour, and keeps it when cancelled", async () => {
    const { page } = renderPanel({ color_primary: "#123456" } as Partial<Page>);
    const user = await openPresets();
    await user.click(screen.getByRole("button", { name: DARK.name }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(`Apply the ${DARK.name} preset?`)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(page().color_primary).toBe("#123456");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("overwrites the palette once the user confirms", async () => {
    const { page } = renderPanel({ color_primary: "#123456" } as Partial<Page>);
    const user = await openPresets();
    await user.click(screen.getByRole("button", { name: DARK.name }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Apply preset" }));
    expect(page().color_primary).toBe(DARK.colors.color_primary);
    expect(page().color_text).toBe(DARK.colors.color_text);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("does not ask when the customised colour already equals the preset's (case-insensitive)", async () => {
    const { page } = renderPanel({ color_primary: LIGHT.colors.color_primary.toLowerCase() } as Partial<Page>);
    const user = await openPresets();
    await user.click(screen.getByRole("button", { name: LIGHT.name }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(page().color_background).toBe(LIGHT.colors.color_background);
  });

  it("'Reset to default colours' restores the light preset (after confirming a custom palette)", async () => {
    const { page } = renderPanel({ color_primary: "#123456" } as Partial<Page>);
    const user = await openPresets();
    await user.click(screen.getByRole("button", { name: "Reset to default colours" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Apply preset" }));
    expect(page().color_primary).toBe(LIGHT.colors.color_primary);
  });
});

describe("DesignPanel hosted groups", () => {
  it("opens the Navbar group and writes a change through to the page", async () => {
    const { page } = renderPanel();
    const user = userEvent.setup();
    await user.click(screen.getByText("Navbar"));
    expect(await screen.findByText("Layout & sizing")).toBeInTheDocument();
    await user.click(screen.getByRole("combobox", { name: "Layout" }));
    await user.click(await screen.findByRole("option", { name: "Logo stacked on top of links" }));
    expect(page().nav_layout).toBe("stacked");
    // The group summary follows the edit.
    expect(screen.getByText("Sticky · Stacked")).toBeInTheDocument();
  });

  it("opens the Footbar group and switches the background type, revealing the gradient colours", async () => {
    const { page } = renderPanel();
    const user = userEvent.setup();
    await user.click(screen.getByText("Footbar"));
    expect(await screen.findByText("Spacing & width")).toBeInTheDocument();
    expect(screen.queryByText("Gradient start")).not.toBeInTheDocument();
    await user.click(screen.getByRole("combobox", { name: "Background type" }));
    await user.click(await screen.findByRole("option", { name: "Gradient" }));
    expect(page().footer_bg_type).toBe("gradient");
    expect(await screen.findByText("Gradient start")).toBeInTheDocument();
  });
});
