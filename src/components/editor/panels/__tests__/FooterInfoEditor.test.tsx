/**
 * FooterInfoEditor tests.
 *
 * Needs EditorLanguageProvider wrapper (component calls useEditorLanguage()).
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FooterInfoEditor } from "../FooterInfoEditor";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import type { Page } from "@/types";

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

function renderEditor(page: Page = makePage(), updatePage = vi.fn()) {
  render(
    <EditorLanguageProvider defaultLanguage="en">
      <FooterInfoEditor page={page} updatePage={updatePage} />
    </EditorLanguageProvider>,
  );
  return { updatePage };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("FooterInfoEditor", () => {
  describe("labels", () => {
    it("renders the Footer Information heading", () => {
      renderEditor();
      expect(screen.getByText("Footer Information")).toBeInTheDocument();
    });

    it("renders Business Name label", () => {
      renderEditor();
      expect(screen.getByLabelText("Business name")).toBeInTheDocument();
    });

    it("renders Description label", () => {
      renderEditor();
      expect(screen.getByLabelText("Description")).toBeInTheDocument();
    });

    it("renders Street address label", () => {
      renderEditor();
      expect(screen.getByLabelText("Street address")).toBeInTheDocument();
    });

    it("renders Email label", () => {
      renderEditor();
      expect(screen.getByLabelText("Email")).toBeInTheDocument();
    });

    it("renders Phone label", () => {
      renderEditor();
      expect(screen.getByLabelText("Phone")).toBeInTheDocument();
    });

    it("renders Website label", () => {
      renderEditor();
      expect(screen.getByLabelText("Website")).toBeInTheDocument();
    });
  });

  describe("existing values", () => {
    it("shows existing business_address value", () => {
      renderEditor(makePage({ business_address: "123 Dance St" }));
      expect(screen.getByDisplayValue("123 Dance St")).toBeInTheDocument();
    });

    it("shows existing business_email value", () => {
      renderEditor(makePage({ business_email: "info@dance.com" }));
      expect(screen.getByDisplayValue("info@dance.com")).toBeInTheDocument();
    });

    it("shows existing business_phone value", () => {
      renderEditor(makePage({ business_phone: "+1 555 000 1234" }));
      expect(screen.getByDisplayValue("+1 555 000 1234")).toBeInTheDocument();
    });

    it("shows existing business_website value", () => {
      renderEditor(makePage({ business_website: "https://dance.example.com" }));
      expect(screen.getByDisplayValue("https://dance.example.com")).toBeInTheDocument();
    });
  });

  describe("updatePage callbacks", () => {
    it("calls updatePage with business_address when address input changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.type(screen.getByLabelText("Street address"), "5 Salsa Ave");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ business_address: expect.stringContaining("5") }),
      );
    });

    it("calls updatePage with business_email when email input changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.type(screen.getByLabelText("Email"), "a@b.com");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ business_email: expect.stringContaining("a") }),
      );
    });

    it("calls updatePage with business_phone when phone input changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.type(screen.getByLabelText("Phone"), "123");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ business_phone: expect.stringContaining("1") }),
      );
    });

    it("calls updatePage with business_website when website input changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.type(screen.getByLabelText("Website"), "https://x.com");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ business_website: expect.stringContaining("h") }),
      );
    });

    it("calls updatePage with business_name (via translation) when name input changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.type(screen.getByLabelText("Business name"), "Tango Club");
      // In default language mode, updatePage is called with the field directly
      expect(updatePage).toHaveBeenCalled();
    });

    it("calls updatePage with a structured address part", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.type(screen.getByLabelText("City"), "Madrid");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ business_locality: expect.stringContaining("M") }),
      );
    });
  });

  describe("business type selector", () => {
    it("renders the business type field", () => {
      renderEditor();
      expect(screen.getByLabelText("Business type")).toBeInTheDocument();
    });
  });
});
