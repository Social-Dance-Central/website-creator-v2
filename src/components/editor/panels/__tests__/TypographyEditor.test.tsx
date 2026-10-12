/**
 * TypographyEditor tests.
 *
 * No mocks needed — component is pure UI (Selects, preview text).
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { TypographyEditor } from "../TypographyEditor";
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
  render(<TypographyEditor page={page} storeApi={storeApi} />);
  return { updatePage };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("TypographyEditor", () => {
  describe("headings and labels", () => {
    it("renders Typography Settings heading", () => {
      renderEditor();
      expect(screen.getByText("Typography Settings")).toBeInTheDocument();
    });

    it("renders Heading Font label", () => {
      renderEditor();
      expect(screen.getByText("Heading Font")).toBeInTheDocument();
    });

    it("renders Body Font label", () => {
      renderEditor();
      expect(screen.getByText("Body Font")).toBeInTheDocument();
    });

    it("renders Typography Preview section", () => {
      renderEditor();
      expect(screen.getByText("Typography Preview")).toBeInTheDocument();
    });

    it("renders Popular Pairings section", () => {
      renderEditor();
      expect(screen.getByText("Popular Pairings")).toBeInTheDocument();
    });
  });

  describe("font defaults", () => {
    it("defaults heading font to Outfit when not set", () => {
      renderEditor();
      expect(screen.getByText("Heading Example")).toHaveAttribute(
        "style",
        expect.stringContaining("Outfit"),
      );
    });

    it("defaults body font to Inter when not set", () => {
      renderEditor();
      // Body text preview contains the font name
      expect(screen.getByText(/Body text in Inter/i)).toBeInTheDocument();
    });

    it("shows page font_heading when set", () => {
      renderEditor(makePage({ font_heading: "Montserrat" }));
      expect(screen.getByText(/Body text in Inter/i)).toBeInTheDocument();
      expect(screen.getByText("Heading Example")).toHaveAttribute(
        "style",
        expect.stringContaining("Montserrat"),
      );
    });

    it("shows page font_body when set", () => {
      renderEditor(makePage({ font_body: "Roboto" }));
      expect(screen.getByText(/Body text in Roboto/i)).toBeInTheDocument();
    });
  });

  describe("popular pairings", () => {
    it("renders the Modern & Clean pairing", () => {
      renderEditor();
      expect(screen.getByText(/Outfit \+ Inter \(Modern & Clean\)/i)).toBeInTheDocument();
    });

    it("renders the Elegant pairing", () => {
      renderEditor();
      expect(screen.getByText(/Playfair Display \+ Lato \(Elegant\)/i)).toBeInTheDocument();
    });

    it("calls updatePage with pairing fonts when a pairing button is clicked", async () => {
      const { userEvent: ue } = await import("@testing-library/user-event");
      const user = ue.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByText(/Outfit \+ Inter \(Modern & Clean\)/i));
      expect(updatePage).toHaveBeenCalledWith({
        font_heading: "Outfit",
        font_body: "Inter",
      });
    });
  });

  describe("helper text", () => {
    it("shows heading font helper text", () => {
      renderEditor();
      expect(screen.getByText("Used for titles, section headers, and important text")).toBeInTheDocument();
    });

    it("shows body font helper text", () => {
      renderEditor();
      expect(screen.getByText("Used for paragraphs, descriptions, and general text")).toBeInTheDocument();
    });
  });
});

describe("TypographyEditor — any Google Font", () => {
  it("commits a sanitized custom heading font on Enter", async () => {
    const { default: userEvent } = await import("@testing-library/user-event");
    const user = userEvent.setup();
    const { updatePage } = renderEditor();
    const input = document.getElementById("font_heading_custom") as HTMLInputElement;
    await user.type(input, "Orbitron;{enter}");
    expect(updatePage).toHaveBeenCalledWith({ font_heading: "Orbitron" });
  });

  it("commits a custom body font on blur and shows it in the field", async () => {
    const { default: userEvent } = await import("@testing-library/user-event");
    const user = userEvent.setup();
    const { updatePage } = renderEditor();
    const input = document.getElementById("font_body_custom") as HTMLInputElement;
    await user.type(input, "Exo 2");
    await user.tab();
    expect(updatePage).toHaveBeenCalledWith({ font_body: "Exo 2" });
  });

  it("pre-fills the field when the current font is not in the list", () => {
    renderEditor(makePage({ font_heading: "Orbitron" }));
    expect((document.getElementById("font_heading_custom") as HTMLInputElement).value).toBe("Orbitron");
    expect((document.getElementById("font_body_custom") as HTMLInputElement).value).toBe("");
  });
});
