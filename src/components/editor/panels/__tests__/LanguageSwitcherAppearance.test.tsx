/**
 * LanguageSwitcherAppearance tests.
 *
 * Mocks: LanguageSwitcher (avoids complex public component rendering).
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
    // The picker controls are gated behind the master toggle; enable it by default so the
    // appearance-control tests exercise the visible state. Toggle-specific tests override this.
    enable_language_picker: true,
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
  describe("single language — returns null", () => {
    it("renders nothing when only one language is enabled", () => {
      const { container } = render(
        <LanguageSwitcherAppearance
          page={makePage({ enabled_languages: ["en"] })}
          updatePage={vi.fn()}
        />,
      );
      expect(container.firstChild).toBeNull();
    });
  });

  describe("master enable toggle (default off)", () => {
    it("renders the toggle and hides the controls when the picker is disabled", () => {
      renderAppearance(makePage({ enable_language_picker: undefined }));
      expect(screen.getByText("Show language picker")).toBeInTheDocument();
      expect(screen.queryByText("Position")).not.toBeInTheDocument();
      expect(screen.queryByText("Display Style")).not.toBeInTheDocument();
      expect(screen.queryByTestId("language-switcher-preview")).not.toBeInTheDocument();
    });

    it("reveals the controls once the picker is enabled", () => {
      renderAppearance(makePage({ enable_language_picker: true }));
      expect(screen.getByText("Position")).toBeInTheDocument();
    });

    it("calls updatePage({ enable_language_picker: true }) when toggled on", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderAppearance(makePage({ enable_language_picker: undefined }));
      await user.click(screen.getByRole("switch"));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ enable_language_picker: true }),
      );
    });
  });

  describe("rendering with multiple languages", () => {
    it("renders the Language Switcher Appearance heading", () => {
      renderAppearance();
      expect(screen.getByText("Language Switcher Appearance")).toBeInTheDocument();
    });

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
      expect(screen.getByText("Display Style")).toBeInTheDocument();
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
      expect(screen.queryByText("Display Style")).not.toBeInTheDocument();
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
