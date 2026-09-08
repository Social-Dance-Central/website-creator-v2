/**
 * FooterLinksEditor tests.
 *
 * No mocks needed — component is pure UI (Inputs, Selects).
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FooterLinksEditor } from "../FooterLinksEditor";
import type { Page } from "@/types";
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
  render(<FooterLinksEditor page={page} storeApi={storeApi} />);
  return { updatePage };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("FooterLinksEditor", () => {
  describe("empty state", () => {
    it("shows the Footer Links label", () => {
      renderEditor();
      expect(screen.getByText("Footer Links")).toBeInTheDocument();
    });

    it("shows the Add Link button", () => {
      renderEditor();
      expect(screen.getByRole("button", { name: /Add Link/i })).toBeInTheDocument();
    });

    it("shows the empty-state message when no links are present", () => {
      renderEditor();
      expect(screen.getByText("No footer links added yet.")).toBeInTheDocument();
    });
  });

  describe("adding links", () => {
    it("calls updatePage with a new link when Add Link is clicked", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByRole("button", { name: /Add Link/i }));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({
          footer_links: expect.arrayContaining([
            expect.objectContaining({ label: "", type: "url", target: "" }),
          ]),
        }),
      );
    });
  });

  describe("rendering existing links", () => {
    const pageWithLink = makePage({
      footer_links: [{ label: "Privacy Policy", type: "url", target: "https://example.com/privacy" }],
    } as Partial<Page>);

    it("renders a labelled row for each footer link", () => {
      renderEditor(pageWithLink);
      expect(screen.getByLabelText("Footer link 1 label")).toBeInTheDocument();
    });

    it("renders the label input with its current value", () => {
      renderEditor(pageWithLink);
      expect(screen.getByDisplayValue("Privacy Policy")).toBeInTheDocument();
    });

    it("renders the URL target input with its current value", () => {
      renderEditor(pageWithLink);
      expect(screen.getByDisplayValue("https://example.com/privacy")).toBeInTheDocument();
    });

    it("does not show the empty-state message when links are present", () => {
      renderEditor(pageWithLink);
      expect(screen.queryByText("No footer links added yet.")).not.toBeInTheDocument();
    });
  });

  describe("editing links", () => {
    it("calls updatePage with updated label when typed into", async () => {
      const user = userEvent.setup();
      const page = makePage({
        footer_links: [{ label: "", type: "url", target: "" }],
      } as Partial<Page>);
      const { updatePage } = renderEditor(page);
      await user.type(screen.getByPlaceholderText("e.g., Terms & Conditions"), "Terms");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({
          footer_links: expect.arrayContaining([
            expect.objectContaining({ label: expect.stringContaining("T") }),
          ]),
        }),
      );
    });

    it("calls updatePage with updated target URL when typed into", async () => {
      const user = userEvent.setup();
      const page = makePage({
        footer_links: [{ label: "Terms", type: "url", target: "" }],
      } as Partial<Page>);
      const { updatePage } = renderEditor(page);
      await user.type(screen.getByPlaceholderText("https://example.com/terms"), "https://a.com");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({
          footer_links: expect.arrayContaining([
            expect.objectContaining({ target: expect.stringContaining("h") }),
          ]),
        }),
      );
    });
  });

  describe("removing links", () => {
    it("calls updatePage without the removed link when trash is clicked", async () => {
      const user = userEvent.setup();
      const page = makePage({
        footer_links: [
          { label: "Privacy", type: "url", target: "https://a.com" },
          { label: "Terms", type: "url", target: "https://b.com" },
        ],
      } as Partial<Page>);
      const { updatePage } = renderEditor(page);
      // Destructive ghost trash buttons (className includes "text-chrome-danger")
      const allBtns = screen.getAllByRole("button");
      const trashBtns = allBtns.filter((b) => b.className.includes("text-chrome-danger"));
      await user.click(trashBtns[0]!);
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({
          footer_links: expect.arrayContaining([
            expect.objectContaining({ label: "Terms" }),
          ]),
        }),
      );
      const lastCall = updatePage.mock.calls.at(-1)?.[0] as { footer_links: unknown[] };
      expect(lastCall.footer_links).toHaveLength(1);
    });
  });

  describe("internal link type", () => {
    it("shows the page selector (not a URL input) when link type is internal", () => {
      const page = makePage({
        footer_links: [{ label: "About", type: "internal", target: "" }],
      } as Partial<Page>);
      renderEditor(page);
      expect(screen.getByLabelText("Footer link 1 page")).toBeInTheDocument();
      expect(screen.queryByLabelText("Footer link 1 URL")).not.toBeInTheDocument();
    });

    it("shows warning when type is internal and no page sections exist", () => {
      const page = makePage({
        footer_links: [{ label: "About", type: "internal", target: "" }],
        sections: [],
      } as Partial<Page>);
      renderEditor(page);
      expect(
        screen.getByText(/Create a section with.*Separate Page.*navigation mode/i),
      ).toBeInTheDocument();
    });

    it("does not show internal-page warning when type is url", () => {
      const page = makePage({
        footer_links: [{ label: "About", type: "url", target: "https://x.com" }],
      } as Partial<Page>);
      renderEditor(page);
      expect(
        screen.queryByText(/Separate Page/i),
      ).not.toBeInTheDocument();
    });
  });
});
