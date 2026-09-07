/**
 * SocialLinksEditor tests.
 *
 * Targets uncovered lines at 42.8% — add/remove/update link flows.
 * No mocks needed — component is pure UI.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SocialLinksEditor } from "../SocialLinksEditor";
import type { Page, SocialLink } from "@/types";
import type { EditorStoreApi } from "@/store";

// ── Helpers ────────────────────────────────────────────────────────────────

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Test Page",
    sections: [],
    ...overrides,
  } as unknown as Page;
}

function makeStore(updatePage = vi.fn()): EditorStoreApi {
  return {
    getState: () => ({ updatePage }),
  } as unknown as EditorStoreApi;
}

function renderEditor(page: Page = makePage(), updatePage = vi.fn()) {
  const storeApi = makeStore(updatePage);
  render(<SocialLinksEditor page={page} storeApi={storeApi} />);
  return { updatePage };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("SocialLinksEditor", () => {
  describe("empty state", () => {
    it("shows the Social Media Links label", () => {
      renderEditor();
      expect(screen.getByText("Social Media Links")).toBeInTheDocument();
    });

    it("shows the Add Link button", () => {
      renderEditor();
      expect(screen.getByRole("button", { name: /Add Link/i })).toBeInTheDocument();
    });

    it("shows the empty-state message when no links are present", () => {
      renderEditor();
      expect(
        screen.getByText(/No social links yet/i),
      ).toBeInTheDocument();
    });
  });

  describe("adding links", () => {
    it("calls updatePage with a new instagram link when Add Link is clicked", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByRole("button", { name: /Add Link/i }));
      expect(updatePage).toHaveBeenCalledWith({
        social_links: expect.arrayContaining([
          expect.objectContaining({ platform: "instagram", url: "" }),
        ]),
      });
    });
  });

  describe("rendering existing links", () => {
    const links: SocialLink[] = [
      { platform: "facebook", url: "https://facebook.com/dance" },
      { platform: "instagram", url: "https://instagram.com/dance" },
    ];

    it("does not show empty-state message when links are present", () => {
      renderEditor(makePage({ social_links: links }));
      expect(screen.queryByText(/No social links yet/i)).not.toBeInTheDocument();
    });

    it("renders a URL input for each link", () => {
      renderEditor(makePage({ social_links: links }));
      const inputs = screen.getAllByPlaceholderText("https://...");
      expect(inputs).toHaveLength(2);
    });

    it("shows the existing URL value in the input", () => {
      renderEditor(makePage({ social_links: links }));
      expect(
        screen.getByDisplayValue("https://facebook.com/dance"),
      ).toBeInTheDocument();
    });
  });

  describe("editing links", () => {
    it("calls updatePage with updated URL when URL input is typed into", async () => {
      const user = userEvent.setup();
      const page = makePage({
        social_links: [{ platform: "instagram", url: "" }],
      });
      const { updatePage } = renderEditor(page);
      await user.type(screen.getByPlaceholderText("https://..."), "https://inst.com");
      expect(updatePage).toHaveBeenCalledWith({
        social_links: expect.arrayContaining([
          expect.objectContaining({ url: expect.stringContaining("h") }),
        ]),
      });
    });
  });

  describe("removing links", () => {
    it("calls updatePage without the removed link when trash button is clicked", async () => {
      const user = userEvent.setup();
      const page = makePage({
        social_links: [
          { platform: "facebook", url: "https://fb.com" },
          { platform: "instagram", url: "https://ig.com" },
        ],
      });
      const { updatePage } = renderEditor(page);
      // Find destructive trash buttons
      const allBtns = screen.getAllByRole("button");
      const trashBtns = allBtns.filter((b) => b.className.includes("text-chrome-danger"));
      await user.click(trashBtns[0]!);
      expect(updatePage).toHaveBeenCalledWith({
        social_links: expect.arrayContaining([
          expect.objectContaining({ platform: "instagram" }),
        ]),
      });
      const lastCall = updatePage.mock.calls.at(-1)?.[0] as { social_links: unknown[] };
      expect(lastCall.social_links).toHaveLength(1);
    });
  });

  describe("platform icons", () => {
    it("renders a platform select trigger for each link", () => {
      const page = makePage({
        social_links: [
          { platform: "tiktok", url: "" },
          { platform: "whatsapp", url: "" },
        ],
      });
      renderEditor(page);
      // Each link has an aria-label for its platform select
      expect(
        screen.getByLabelText("Social link 1 platform"),
      ).toBeInTheDocument();
      expect(
        screen.getByLabelText("Social link 2 platform"),
      ).toBeInTheDocument();
    });
  });
});
