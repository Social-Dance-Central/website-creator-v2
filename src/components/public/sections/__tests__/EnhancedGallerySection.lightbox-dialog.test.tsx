/**
 * The gallery lightbox is a modal dialog on the shared primitives like every
 * other public overlay: Base UI Dialog (role dialog, focus moved in and trapped, the page
 * behind inert), on the `APP_Z.dialog` layer (not a literal z-[9999]), portalled into the
 * page's themed root so the site theme applies, and focus returns to where it was on close.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import EnhancedGallerySection from "../EnhancedGallerySection";
import { APP_Z } from "@/components/public/app-layers";

const images = [
  { url: "https://example.com/1.jpg", altText: "Uno" },
  { url: "https://example.com/2.jpg", altText: "Dos" },
  { url: "https://example.com/3.jpg" },
];

function renderInThemedRoot() {
  return render(
    <div data-theme-root data-testid="theme-root">
      <button type="button">before</button>
      <EnhancedGallerySection images={images} layout="grid" />
    </div>,
  );
}

function openAt(container: HTMLElement, index: number) {
  const thumbs = container.querySelectorAll(".cursor-pointer");
  const thumb = thumbs[index];
  if (!thumb) throw new Error("no thumbnail");
  fireEvent.click(thumb);
}

describe("gallery lightbox dialog", () => {
  it("is a modal dialog on the app layer scale, inside the themed root", async () => {
    const { container } = renderInThemedRoot();
    openAt(container, 0);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveAttribute("data-gallery-lightbox");
    expect(dialog.className).toContain(APP_Z.dialog);
    expect(dialog.className).not.toContain("z-[9999]");
    expect(screen.getByTestId("theme-root").contains(dialog)).toBe(true);
    // Named by the image's alt text.
    expect(dialog).toHaveAccessibleName("Uno");
    // The page behind is inert (hidden from assistive technology) while it is open.
    expect(screen.queryByRole("button", { name: "before" })).not.toBeInTheDocument();
  });

  it("moves focus into the lightbox and keeps Tab inside it", async () => {
    const user = userEvent.setup();
    const { container } = renderInThemedRoot();
    screen.getByRole("button", { name: "before" }).focus();
    openAt(container, 0);
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => { expect(dialog.contains(document.activeElement)).toBe(true); });
    // Base UI's wrap-around guards redirect asynchronously, so wait after each Tab.
    for (let i = 0; i < 5; i += 1) {
      await user.tab();
      await waitFor(() => { expect(dialog.contains(document.activeElement)).toBe(true); });
    }
  });

  it("leaves the page scrollable after the lightbox is closed", async () => {
    const user = userEvent.setup();
    // Start from a clean baseline (other tests in this file leave a dialog open).
    document.body.style.overflow = "";
    const { container } = renderInThemedRoot();
    openAt(container, 0);
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Close lightbox" }));
    await waitFor(() => { expect(screen.queryByRole("dialog")).not.toBeInTheDocument(); });
    // The gallery must not leave the body locked with overflow:hidden; doing so
    // made the whole page unscrollable after dismissing a photo.
    await waitFor(() => { expect(document.body.style.overflow).toBe(""); });
  });

  it("returns focus to where it was when closed", async () => {
    const user = userEvent.setup();
    const { container } = renderInThemedRoot();
    const before = screen.getByRole("button", { name: "before" });
    before.focus();
    openAt(container, 1);
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => { expect(dialog.contains(document.activeElement)).toBe(true); });
    await user.click(within(dialog).getByRole("button", { name: "Close lightbox" }));
    await waitFor(() => { expect(screen.queryByRole("dialog")).not.toBeInTheDocument(); });
    await waitFor(() => { expect(document.activeElement).toBe(before); });
  });
});
