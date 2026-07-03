/**
 * LanguageSelectorInline tests.
 *
 * Mocks: LanguageFlag (avoids flag-emoji rendering), EditorLanguageContext
 * is used via the real EditorLanguageProvider.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LanguageSelectorInline } from "../LanguageSelectorInline";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("@/lib/public/LanguageFlag", () => ({
  LanguageFlag: ({ language }: { language?: { code: string } }) => (
    <span data-testid={`flag-${language?.code ?? "unknown"}`} />
  ),
}));

// ── Helpers ────────────────────────────────────────────────────────────────

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Test Page",
    sections: [],
    default_language: "en",
    enabled_languages: ["en"],
    ...overrides,
  } as unknown as Page;
}

function makeStore(updatePage = vi.fn()): EditorStoreApi {
  return {
    getState: () => ({ updatePage }),
  } as unknown as EditorStoreApi;
}

function renderSelector(page: Page = makePage(), updatePage = vi.fn()) {
  const storeApi = makeStore(updatePage);
  render(
    <EditorLanguageProvider>
      <LanguageSelectorInline page={page} storeApi={storeApi} />
    </EditorLanguageProvider>,
  );
  return { updatePage };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("LanguageSelectorInline", () => {
  describe("single language — renders nothing", () => {
    it("returns null when only one language is enabled", () => {
      const { container } = render(
        <EditorLanguageProvider>
          <LanguageSelectorInline
            page={makePage({ enabled_languages: ["en"] })}
            storeApi={makeStore()}
          />
        </EditorLanguageProvider>,
      );
      // Nothing rendered — container only has the wrapping div from RTL
      expect(container.firstChild).toBeNull();
    });
  });

  describe("multiple languages", () => {
    const multiPage = makePage({
      enabled_languages: ["en", "es"],
      default_language: "en",
    });

    it("renders the 'Editing Language' heading", () => {
      renderSelector(multiPage);
      expect(screen.getByText("Editing Language")).toBeInTheDocument();
    });

    it("renders a button for each enabled language", () => {
      renderSelector(multiPage);
      // nativeName for "en" is "English", "es" is "Español"
      expect(screen.getByText("English")).toBeInTheDocument();
      expect(screen.getByText("Español")).toBeInTheDocument();
    });

    it("renders the Default label for the default language", () => {
      renderSelector(multiPage);
      expect(screen.getByText("Default")).toBeInTheDocument();
    });

    it("renders the Active badge for the currently selected language (defaults to default lang)", () => {
      renderSelector(multiPage);
      expect(screen.getByText("Active")).toBeInTheDocument();
    });

    it("renders flags for each language", () => {
      renderSelector(multiPage);
      expect(screen.getByTestId("flag-en")).toBeInTheDocument();
      expect(screen.getByTestId("flag-es")).toBeInTheDocument();
    });
  });

  describe("language switching", () => {
    it("shows 'Copy from English' panel after switching to a non-default language", async () => {
      const user = userEvent.setup();
      const multiPage = makePage({
        enabled_languages: ["en", "es"],
        default_language: "en",
      });
      renderSelector(multiPage);
      // Click the Español button to switch to Spanish
      await user.click(screen.getByText("Español"));
      // Copy from default panel appears
      expect(screen.getByText(/Copy from/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Copy/i })).toBeInTheDocument();
    });

    it("calls updatePage with translations when Copy button is clicked", async () => {
      const user = userEvent.setup();
      const multiPage = makePage({
        enabled_languages: ["en", "es"],
        default_language: "en",
        title: "Hello World",
      });
      const { updatePage } = renderSelector(multiPage);
      await user.click(screen.getByText("Español"));
      await user.click(screen.getByRole("button", { name: /Copy/i }));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ translations: expect.anything() }),
      );
    });
  });

  describe("copy from default panel", () => {
    it("does NOT show copy panel when viewing the default language", () => {
      const multiPage = makePage({
        enabled_languages: ["en", "es"],
        default_language: "en",
      });
      renderSelector(multiPage);
      // On initial render the default lang (en) is active — no copy panel
      expect(screen.queryByRole("button", { name: /^Copy$/i })).not.toBeInTheDocument();
    });
  });
});
