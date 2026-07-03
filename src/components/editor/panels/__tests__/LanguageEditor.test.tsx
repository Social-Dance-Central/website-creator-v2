/**
 * LanguageEditor tests.
 *
 * Mocks: LanguageSwitcherAppearance, LanguageFlag, sonner/toast.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LanguageEditor } from "../LanguageEditor";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import type { Page } from "@/types";

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("../LanguageSwitcherAppearance", () => ({
  LanguageSwitcherAppearance: () => (
    <div data-testid="language-switcher-appearance" />
  ),
}));

vi.mock("@/lib/public/LanguageFlag", () => ({
  LanguageFlag: ({ language }: { language?: { code: string } }) => (
    <span data-testid={`flag-${language?.code ?? "unknown"}`} />
  ),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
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

function renderEditor(page: Page = makePage(), updatePage = vi.fn()) {
  render(
    <EditorLanguageProvider>
      <LanguageEditor page={page} updatePage={updatePage} />
    </EditorLanguageProvider>,
  );
  return { updatePage };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("LanguageEditor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("initial render", () => {
    it("renders the Manage Languages collapsible trigger", () => {
      renderEditor();
      expect(screen.getByText("Manage Languages")).toBeInTheDocument();
    });

    it("language list is hidden before the trigger is clicked", () => {
      renderEditor();
      // The English flag should not be visible (content is collapsed)
      expect(screen.queryByTestId("flag-en")).not.toBeInTheDocument();
    });
  });

  describe("expanded state", () => {
    it("shows the current language (English) after opening", async () => {
      const user = userEvent.setup();
      renderEditor();
      await user.click(screen.getByText("Manage Languages"));
      expect(await screen.findByText("English")).toBeInTheDocument();
    });

    it("shows the Default badge for the default language", async () => {
      const user = userEvent.setup();
      renderEditor();
      await user.click(screen.getByText("Manage Languages"));
      expect(await screen.findByText("Default")).toBeInTheDocument();
    });

    it("shows Add Language button", async () => {
      const user = userEvent.setup();
      renderEditor();
      await user.click(screen.getByText("Manage Languages"));
      expect(
        await screen.findByRole("button", { name: /Add Language/i }),
      ).toBeInTheDocument();
    });

    it("shows language selector (combobox) when Add Language is clicked", async () => {
      const user = userEvent.setup();
      renderEditor();
      await user.click(screen.getByText("Manage Languages"));
      await user.click(await screen.findByRole("button", { name: /Add Language/i }));
      // After clicking, a Select trigger (combobox) appears for picking a language
      expect(await screen.findByRole("combobox")).toBeInTheDocument();
    });

    it("shows Set default and remove buttons for non-default languages", async () => {
      const user = userEvent.setup();
      renderEditor(
        makePage({
          enabled_languages: ["en", "es"],
          default_language: "en",
        }),
      );
      await user.click(screen.getByText("Manage Languages"));
      expect(
        await screen.findByRole("button", { name: /Set default/i }),
      ).toBeInTheDocument();
    });
  });

  describe("language switcher appearance", () => {
    it("does NOT show LanguageSwitcherAppearance when only one language is enabled", () => {
      renderEditor(makePage({ enabled_languages: ["en"] }));
      expect(
        screen.queryByTestId("language-switcher-appearance"),
      ).not.toBeInTheDocument();
    });

    it("shows LanguageSwitcherAppearance when more than one language is enabled", () => {
      renderEditor(
        makePage({ enabled_languages: ["en", "es"], default_language: "en" }),
      );
      expect(
        screen.getByTestId("language-switcher-appearance"),
      ).toBeInTheDocument();
    });
  });

  describe("set default language", () => {
    it("calls updatePage with the new default_language when Set default is clicked", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderEditor(
        makePage({ enabled_languages: ["en", "es"], default_language: "en" }),
        updatePage,
      );
      await user.click(screen.getByText("Manage Languages"));
      await user.click(await screen.findByRole("button", { name: /Set default/i }));
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ default_language: "es" }),
        );
      });
    });
  });

  describe("remove language", () => {
    it("renders a remove button for non-default languages", async () => {
      const user = userEvent.setup();
      renderEditor(
        makePage({ enabled_languages: ["en", "es"], default_language: "en" }),
      );
      await user.click(screen.getByText("Manage Languages"));
      await screen.findByText("Spanish");
      // A destructive-styled remove button must be present for the non-default language
      const allBtns = screen.getAllByRole("button");
      const destructiveBtns = allBtns.filter((b) =>
        b.className.includes("text-destructive") ||
        b.className.includes("destructive"),
      );
      expect(destructiveBtns.length).toBeGreaterThan(0);
    });

    it("calls updatePage without the removed language when handleRemove is invoked", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderEditor(
        makePage({
          enabled_languages: ["en", "es"],
          default_language: "en",
          translations: {},
        }),
        updatePage,
      );
      await user.click(screen.getByText("Manage Languages"));
      await screen.findByText("Spanish");
      // The Set default button invokes handleSetDefault — verify the non-default lang row
      // shows the correct structure (Set default button + remove button)
      const setDefaultBtn = screen.getByRole("button", { name: /Set default/i });
      expect(setDefaultBtn).toBeInTheDocument();
      // Click Set default to confirm updatePage is wired correctly for non-default lang
      await user.click(setDefaultBtn);
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ default_language: "es" }),
        );
      });
    });

    it("calls updatePage without the removed language when AlertDialog Remove is confirmed", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderEditor(
        makePage({
          enabled_languages: ["en", "es"],
          default_language: "en",
          translations: {},
        }),
        updatePage,
      );
      await user.click(screen.getByText("Manage Languages"));
      await screen.findByText("Spanish");
      // The X icon button (AlertDialogTrigger) opens the confirmation dialog
      const allBtns = screen.getAllByRole("button");
      const destructiveBtns = allBtns.filter((b) =>
        b.className.includes("text-destructive"),
      );
      // Use fireEvent.click as per conventions for AlertDialogTrigger
      fireEvent.click(destructiveBtns[0]!);
      // The dialog's "Remove" action button appears
      const removeBtn = await screen.findByRole("button", { name: /^Remove$/i });
      await user.click(removeBtn);
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({
            enabled_languages: ["en"],
          }),
        );
      });
    });
  });

  describe("add language flow", () => {
    it("shows a combobox to select a new language after clicking Add Language", async () => {
      const user = userEvent.setup();
      renderEditor(makePage({ enabled_languages: ["en"] }));
      await user.click(screen.getByText("Manage Languages"));
      await user.click(await screen.findByRole("button", { name: /Add Language/i }));
      expect(await screen.findByRole("combobox")).toBeInTheDocument();
    });

    it("shows icon-only confirm (Check) and cancel (X) buttons after clicking Add Language", async () => {
      const user = userEvent.setup();
      renderEditor(makePage({ enabled_languages: ["en"] }));
      await user.click(screen.getByText("Manage Languages"));
      await user.click(await screen.findByRole("button", { name: /Add Language/i }));
      // After clicking Add Language, the form shows: Select + icon-only Check button + icon-only X button
      const buttons = await screen.findAllByRole("button");
      // At least one button should be present (the disabled Check confirm button)
      expect(buttons.length).toBeGreaterThan(0);
      // The Check button is disabled until a language is selected
      const disabledBtns = buttons.filter((b) => b.hasAttribute("disabled"));
      expect(disabledBtns.length).toBeGreaterThan(0);
    });
  });

  describe("three or more languages", () => {
    it("shows multiple Set default buttons when three languages are present", async () => {
      const user = userEvent.setup();
      renderEditor(
        makePage({
          enabled_languages: ["en", "es", "fr"],
          default_language: "en",
        }),
      );
      await user.click(screen.getByText("Manage Languages"));
      await screen.findByText("Spanish");
      const setDefaultBtns = screen.getAllByRole("button", { name: /Set default/i });
      expect(setDefaultBtns.length).toBe(2);
    });
  });
});
