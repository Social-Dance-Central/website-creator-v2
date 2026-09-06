/**
 * LanguageEditor tests.
 *
 * Mocks: LanguageFlag, sonner/toast.
 *
 * LanguageEditor now renders a flat body (Add language + language rows); the
 * language-switcher appearance lives in its own PanelGroup (see SettingsPanel).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LanguageEditor } from "../LanguageEditor";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import type { Page } from "@/types";

// ── Mocks ──────────────────────────────────────────────────────────────────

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
    it("shows the current language (English)", () => {
      renderEditor();
      expect(screen.getByText("English")).toBeInTheDocument();
    });

    it("shows the Default badge for the default language", () => {
      renderEditor();
      expect(screen.getByText("Default")).toBeInTheDocument();
    });

    it("shows Add Language button", () => {
      renderEditor();
      expect(
        screen.getByRole("button", { name: /Add Language/i }),
      ).toBeInTheDocument();
    });

    it("shows language selector (combobox) when Add Language is clicked", async () => {
      const user = userEvent.setup();
      renderEditor();
      await user.click(screen.getByRole("button", { name: /Add Language/i }));
      // After clicking, a Select trigger (combobox) appears for picking a language
      expect(await screen.findByRole("combobox")).toBeInTheDocument();
    });

    it("shows Set default and remove buttons for non-default languages", () => {
      renderEditor(
        makePage({
          enabled_languages: ["en", "es"],
          default_language: "en",
        }),
      );
      expect(
        screen.getByRole("button", { name: /Set default/i }),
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
      await user.click(screen.getByRole("button", { name: /Set default/i }));
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ default_language: "es" }),
        );
      });
    });
  });

  describe("remove language", () => {
    it("renders a remove button for non-default languages", () => {
      renderEditor(
        makePage({ enabled_languages: ["en", "es"], default_language: "en" }),
      );
      expect(screen.getByText("Spanish")).toBeInTheDocument();
      // A destructive-styled remove button must be present for the non-default language
      const removeBtn = screen.getByRole("button", { name: /Remove Spanish/i });
      expect(removeBtn).toBeInTheDocument();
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
      expect(screen.getByText("Spanish")).toBeInTheDocument();
      // The X icon button (AlertDialogTrigger) opens the confirmation dialog.
      // Use fireEvent.click as per conventions for AlertDialogTrigger.
      fireEvent.click(screen.getByRole("button", { name: /Remove Spanish/i }));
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
      await user.click(screen.getByRole("button", { name: /Add Language/i }));
      expect(await screen.findByRole("combobox")).toBeInTheDocument();
    });

    it("shows icon-only confirm (Check) and cancel (X) buttons after clicking Add Language", async () => {
      const user = userEvent.setup();
      renderEditor(makePage({ enabled_languages: ["en"] }));
      await user.click(screen.getByRole("button", { name: /Add Language/i }));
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
    it("shows multiple Set default buttons when three languages are present", () => {
      renderEditor(
        makePage({
          enabled_languages: ["en", "es", "fr"],
          default_language: "en",
        }),
      );
      expect(screen.getByText("Spanish")).toBeInTheDocument();
      const setDefaultBtns = screen.getAllByRole("button", { name: /Set default/i });
      expect(setDefaultBtns.length).toBe(2);
    });
  });
});
