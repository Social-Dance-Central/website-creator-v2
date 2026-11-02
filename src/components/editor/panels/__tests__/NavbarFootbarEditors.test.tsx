/**
 * NavbarEditor + FootbarEditor: every control writes exactly its own page field (one patch per
 * interaction), and conditional controls (CTA, gradient / image footers, progress colour) appear
 * only when their parent option is on. `updatePage` is the seam, so each case reads as
 * "user does X -> page patch is Y".
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NavbarEditor } from "../NavbarEditor";
import { FootbarEditor } from "../FootbarEditor";
import type { EditorStoreApi } from "@/store";
import type { Page } from "@/types";

vi.mock("@/components/editor/shared/ColorPickerPopover", () => ({ ColorPickerPopover: () => null }));
vi.mock("@/components/editor/shared/ImageUpload", () => ({
  ImageUpload: ({ label, onChange }: { label: string; onChange: (url: string) => void }) => (
    <div>
      <button type="button" onClick={() => { onChange("https://img.test/a.png"); }}>{`set ${label}`}</button>
      <button type="button" onClick={() => { onChange(""); }}>{`clear ${label}`}</button>
    </div>
  ),
}));

const updatePage = vi.fn();
const storeApi = { getState: () => ({ updatePage }) } as unknown as EditorStoreApi;
const page = (over: Partial<Page> = {}) => ({ id: "p1", owner_id: "o", title: "T", sections: [], ...over }) as unknown as Page;

beforeEach(() => {
  updatePage.mockReset();
});

/** Click the radio `option` inside the segmented control named `group`. */
async function pick(group: string, option: string) {
  await userEvent.click(within(screen.getByRole("radiogroup", { name: group })).getByRole("radio", { name: option }));
}
async function choose(combobox: string, option: string) {
  await userEvent.click(screen.getByRole("combobox", { name: combobox }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
}
/** Press the ArrowRight key on the slider thumb of the slider named `name`. */
function nudge(name: string) {
  fireEvent.keyDown(screen.getByRole("slider", { name }), { key: "ArrowRight" });
}

describe("NavbarEditor", () => {
  it.each([
    ["Layout", "Logo left, links centered", { nav_layout: "centered" }],
    ["Layout", "Logo centered, links split", { nav_layout: "split" }],
  ])("select %s -> %s", async (box, option, patch) => {
    render(<NavbarEditor page={page()} storeApi={storeApi} />);
    await choose(box, option);
    expect(updatePage).toHaveBeenCalledWith(patch);
  });

  it.each([
    ["Bar height", "Tall", { nav_height: "tall" }],
    ["Navbar width", "Full width", { nav_width: "full" }],
    ["Link weight", "Bold", { nav_link_weight: "bold" }],
  ])("segmented %s -> %s", async (group, option, patch) => {
    render(<NavbarEditor page={page()} storeApi={storeApi} />);
    await pick(group, option);
    expect(updatePage).toHaveBeenCalledWith(patch);
  });

  it.each([
    ["Sticky navbar", { nav_sticky: false }],
    ["Bottom border", { nav_show_border: false }],
    ["Uppercase links", { nav_link_uppercase: true }],
    ["Scroll progress bar", { nav_show_progress: false }],
    ["Show CTA button", { nav_show_cta: true }],
  ])("switch %s", async (label, patch) => {
    render(<NavbarEditor page={page()} storeApi={storeApi} />);
    await userEvent.click(screen.getByRole("switch", { name: (accessible) => accessible.startsWith(label) }));
    expect(updatePage).toHaveBeenCalledWith(patch);
  });

  it.each([
    ["Logo size", { nav_logo_height: 42 }],
    ["Background opacity", { nav_background_opacity: 95 }],
    ["Link size", { nav_link_size: 17 }],
    ["Letter spacing", { nav_link_letter_spacing: 0.5 }],
  ])("slider %s steps one notch", (name, patch) => {
    render(<NavbarEditor page={page()} storeApi={storeApi} />);
    nudge(name);
    expect(updatePage).toHaveBeenCalledWith(patch);
  });

  it("writes the link font as typed", () => {
    render(<NavbarEditor page={page()} storeApi={storeApi} />);
    fireEvent.change(screen.getByLabelText("Link font"), { target: { value: "Unbounded" } });
    expect(updatePage).toHaveBeenCalledWith({ nav_font: "Unbounded" });
  });

  it("hides the CTA options until the CTA is enabled, then edits them", async () => {
    const { rerender } = render(<NavbarEditor page={page()} storeApi={storeApi} />);
    expect(screen.queryByLabelText("CTA label")).not.toBeInTheDocument();

    rerender(<NavbarEditor page={page({ nav_show_cta: true })} storeApi={storeApi} />);
    fireEvent.change(screen.getByLabelText("CTA label"), { target: { value: "Tickets" } });
    expect(updatePage).toHaveBeenLastCalledWith({ nav_cta_label: "Tickets" });
    await pick("CTA style", "Outline");
    expect(updatePage).toHaveBeenLastCalledWith({ nav_cta_style: "outline" });
    // Solid CTA exposes a text colour; outline folds it away and renames the colour.
    expect(screen.getByText("CTA background")).toBeInTheDocument();
    expect(screen.getByText("CTA text")).toBeInTheDocument();
    rerender(<NavbarEditor page={page({ nav_show_cta: true, nav_cta_style: "outline" })} storeApi={storeApi} />);
    expect(screen.getByText("CTA colour")).toBeInTheDocument();
    expect(screen.queryByText("CTA text")).not.toBeInTheDocument();
  });

  it("shows the progress colour only while the progress bar is on", () => {
    const { rerender } = render(<NavbarEditor page={page()} storeApi={storeApi} />);
    expect(screen.getByText("Progress bar colour")).toBeInTheDocument();
    rerender(<NavbarEditor page={page({ nav_show_progress: false })} storeApi={storeApi} />);
    expect(screen.queryByText("Progress bar colour")).not.toBeInTheDocument();
  });

  it("reflects saved values in the controls", () => {
    render(<NavbarEditor page={page({ nav_height: "compact", nav_sticky: false, nav_link_uppercase: true })} storeApi={storeApi} />);
    expect(within(screen.getByRole("radiogroup", { name: "Bar height" })).getByRole("radio", { name: "Compact" })).toBeChecked();
    expect(screen.getByRole("switch", { name: /Sticky navbar/ })).not.toBeChecked();
    expect(screen.getByRole("switch", { name: /Uppercase links/ })).toBeChecked();
  });
});

describe("FootbarEditor", () => {
  it.each([
    ["Background type", "Gradient", { footer_bg_type: "gradient" }],
    ["Vertical padding", "Extra large", { footer_padding_y: "xlarge" }],
    ["Max width", "Full width", { footer_max_width: "full" }],
    ["Block spacing", "Tight", { footer_block_gap: "tight" }],
    ["Heading size", "Small", { footer_heading_size: "sm" }],
    ["Link style", "Plain (no underline)", { footer_link_style: "plain" }],
  ])("select %s -> %s", async (box, option, patch) => {
    render(<FootbarEditor page={page()} storeApi={storeApi} />);
    await choose(box, option);
    expect(updatePage).toHaveBeenCalledWith(patch);
  });

  it.each([
    ["Business info columns", "1 column", { footer_columns: "1" }],
    ["Business info alignment", "Right", { footer_business_align: "right" }],
    ["Social links alignment", "Left", { footer_social_align: "left" }],
    ["Footer links alignment", "Right", { footer_links_align: "right" }],
    ["Bottom bar alignment", "Center", { footer_bottom_align: "center" }],
    ["Body text size", "Small", { footer_body_size: "sm" }],
    ["Social icon shape", "Rounded", { footer_social_icon_shape: "rounded" }],
  ])("segmented %s -> %s", async (group, option, patch) => {
    render(<FootbarEditor page={page()} storeApi={storeApi} />);
    await pick(group, option);
    expect(updatePage).toHaveBeenCalledWith(patch);
  });

  it.each([
    ["Top border", { footer_show_top_border: false }],
    ["Bottom divider", { footer_show_bottom_divider: false }],
  ])("switch %s", async (label, patch) => {
    render(<FootbarEditor page={page()} storeApi={storeApi} />);
    await userEvent.click(screen.getByRole("switch", { name: (accessible) => accessible.startsWith(label) }));
    expect(updatePage).toHaveBeenCalledWith(patch);
  });

  it("shows gradient colours only for the gradient background", () => {
    const { rerender } = render(<FootbarEditor page={page()} storeApi={storeApi} />);
    expect(screen.queryByText("Gradient start")).not.toBeInTheDocument();
    expect(screen.queryByText("Background image")).not.toBeInTheDocument();
    rerender(<FootbarEditor page={page({ footer_bg_type: "gradient" })} storeApi={storeApi} />);
    expect(screen.getByText("Gradient start")).toBeInTheDocument();
    expect(screen.getByText("Gradient end")).toBeInTheDocument();
    expect(screen.queryByText("Background image")).not.toBeInTheDocument();
  });

  describe("image background", () => {
    const withImage = (over: Partial<Page> = {}) => page({ footer_bg_type: "image", ...over });

    it("adds the image together with a default focal point", async () => {
      render(<FootbarEditor page={withImage()} storeApi={storeApi} />);
      await userEvent.click(screen.getByRole("button", { name: "set Background image" }));
      expect(updatePage).toHaveBeenCalledWith({ footer_bg_image: "https://img.test/a.png", footer_bg_focal: { x: 0.5, y: 0.5 } });
    });

    it("keeps an existing focal point and offers the picker once an image exists", async () => {
      render(<FootbarEditor page={withImage({ footer_bg_image: "https://img.test/old.png", footer_bg_focal: { x: 0.2, y: 0.8 } })} storeApi={storeApi} />);
      expect(screen.getByRole("application")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "set Background image" }));
      expect(updatePage).toHaveBeenLastCalledWith({ footer_bg_image: "https://img.test/a.png", footer_bg_focal: { x: 0.2, y: 0.8 } });
      fireEvent.keyDown(screen.getByRole("application"), { key: "Home" });
      expect(updatePage).toHaveBeenLastCalledWith({ footer_bg_focal: { x: 0, y: 0 } });
    });

    it("clearing the image writes only the image field; no picker without an image", async () => {
      render(<FootbarEditor page={withImage()} storeApi={storeApi} />);
      expect(screen.queryByRole("application")).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "clear Background image" }));
      expect(updatePage).toHaveBeenCalledWith({ footer_bg_image: "" });
    });

    it("writes the mobile image and the overlay darkness as a 0-1 fraction", async () => {
      render(<FootbarEditor page={withImage({ footer_overlay_opacity: 0.4 })} storeApi={storeApi} />);
      await userEvent.click(screen.getByRole("button", { name: "set Background image (mobile)" }));
      expect(updatePage).toHaveBeenLastCalledWith({ footer_bg_image_mobile: "https://img.test/a.png" });
      nudge("Overlay darkness");
      expect(updatePage).toHaveBeenLastCalledWith({ footer_overlay_opacity: 0.45 });
    });
  });
});
