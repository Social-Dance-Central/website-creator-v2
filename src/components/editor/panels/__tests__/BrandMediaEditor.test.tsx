/**
 * BrandMediaEditor tests.
 *
 * Mocks ImageUpload to avoid upload side-effects.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BrandMediaEditor } from "../BrandMediaEditor";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("@/components/editor/shared/ImageUpload", () => ({
  ImageUpload: ({
    label,
    onChange,
  }: {
    label?: string;
    value?: string;
    onChange: (url: string) => void;
    pageId?: string;
  }) => (
    <div>
      <span>{label}</span>
      <button data-testid="image-upload-trigger" onClick={() => { onChange("https://cdn.example.com/logo.png"); }}>
        Upload
      </button>
    </div>
  ),
}));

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
  render(<BrandMediaEditor page={page} storeApi={storeApi} />);
  return { updatePage };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("BrandMediaEditor", () => {
  describe("rendering", () => {
    it("renders the Logo label via ImageUpload stub", () => {
      renderEditor();
      expect(screen.getByText("Logo")).toBeInTheDocument();
    });

    it("renders the Logo Alt Text label", () => {
      renderEditor();
      expect(screen.getByLabelText("Logo Alt Text")).toBeInTheDocument();
    });

    it("renders the alt text helper text", () => {
      renderEditor();
      expect(
        screen.getByText(/Describes your logo for screen readers and SEO/i),
      ).toBeInTheDocument();
    });
  });

  describe("existing values", () => {
    it("shows existing logo_alt value in the input", () => {
      renderEditor(makePage({ logo_alt: "Dance Studio Logo" }));
      expect(screen.getByDisplayValue("Dance Studio Logo")).toBeInTheDocument();
    });

    it("uses page title as placeholder when logo_alt is empty", () => {
      renderEditor(makePage({ title: "My Studio", logo_alt: undefined }));
      expect(screen.getByPlaceholderText("My Studio")).toBeInTheDocument();
    });
  });

  describe("updatePage callbacks", () => {
    it("calls updatePage with logo URL when ImageUpload fires onChange", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.click(screen.getByTestId("image-upload-trigger"));
      expect(updatePage).toHaveBeenCalledWith({
        logo: "https://cdn.example.com/logo.png",
      });
    });

    it("calls updatePage with logo_alt when alt text input changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.type(screen.getByLabelText("Logo Alt Text"), "My Logo");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ logo_alt: expect.stringContaining("M") }),
      );
    });
  });
});
