/**
 * LanguageSwitcherAppearance tests.
 *
 * Mocks: LanguageSwitcher (avoids complex public component rendering).
 *
 * The master enable toggle now lives on the enclosing PanelGroup header (Settings
 * tab), so this component renders a flat body of appearance options only.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LanguageSwitcherAppearance } from "../LanguageSwitcherAppearance";
import type { Page } from "@/types";

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("@/components/public/navigation/LanguageSwitcher", () => ({
  LanguageSwitcher: ({
    displayStyle,
    currentLanguage,
  }: {
    displayStyle: string;
    currentLanguage: string;
    enabledLanguages: string[];
    onLanguageChange: (lang: string) => void;
    textColor: string;
    backgroundColor: string;
  }) => (
    <div
      data-testid="language-switcher-preview"
      data-style={displayStyle}
      data-lang={currentLanguage}
    />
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
    enabled_languages: ["en", "es"],
    language_switcher_position: "navbar",
    language_switcher_style: "dropdown",
    ...overrides,
  } as unknown as Page;
}

function renderAppearance(page: Page = makePage(), updatePage = vi.fn()) {
  render(<LanguageSwitcherAppearance page={page} updatePage={updatePage} />);
  return { updatePage };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("LanguageSwitcherAppearance", () => {
  describe("single language", () => {
    it("renders a hint instead of the controls when only one language is enabled", () => {
      renderAppearance(makePage({ enabled_languages: ["en"] }));
      expect(
        screen.getByText(/Add a second language to use the switcher/i),
      ).toBeInTheDocument();
      expect(screen.queryByText("Position")).not.toBeInTheDocument();
    });
  });

  describe("rendering with multiple languages", () => {
    it("renders the Position label", () => {
      renderAppearance();
      expect(screen.getByText("Position")).toBeInTheDocument();
    });

    it("renders all five position buttons", () => {
      renderAppearance();
      expect(screen.getByRole("button", { name: /Navbar/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Hero/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Floating/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Footer/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Hidden/i })).toBeInTheDocument();
    });

    it("renders the Display Style select when position is not hidden", () => {
      renderAppearance();
      expect(screen.getByText("Display style")).toBeInTheDocument();
    });

    it("renders the live preview when position is not hidden", () => {
      renderAppearance();
      expect(screen.getByTestId("language-switcher-preview")).toBeInTheDocument();
    });
  });

  describe("position selection", () => {
    it("calls updatePage with language_switcher_position when a position button is clicked", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderAppearance(makePage({ language_switcher_position: "navbar" }));
      await user.click(screen.getByRole("button", { name: /Footer/i }));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ language_switcher_position: "footer" }),
      );
    });

    it("calls updatePage with 'floating' when Floating is clicked", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderAppearance();
      await user.click(screen.getByRole("button", { name: /Floating/i }));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ language_switcher_position: "floating" }),
      );
    });
  });

  describe("hidden position", () => {
    it("hides Display Style select when position is hidden", () => {
      renderAppearance(makePage({ language_switcher_position: "hidden" }));
      expect(screen.queryByText("Display style")).not.toBeInTheDocument();
    });

    it("hides the live preview when position is hidden", () => {
      renderAppearance(makePage({ language_switcher_position: "hidden" }));
      expect(screen.queryByTestId("language-switcher-preview")).not.toBeInTheDocument();
    });
  });

  describe("display style select", () => {
    it("calls updatePage with language_switcher_style when style select changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderAppearance(
        makePage({ language_switcher_style: "dropdown" }),
      );
      const combobox = screen.getByRole("combobox");
      await user.click(combobox);
      await user.click(await screen.findByRole("option", { name: /Flags Only/i }));
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ language_switcher_style: "flags-only" }),
        );
      });
    });
  });

  describe("position description text", () => {
    it("shows position description below the position grid", () => {
      renderAppearance(makePage({ language_switcher_position: "navbar" }));
      expect(screen.getByText("In the navigation bar")).toBeInTheDocument();
    });
  });
});
