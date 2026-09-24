import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LanguageSwitcher } from "@/components/editor/LanguageSwitcher";
import { EditorI18nProvider } from "@/i18n/EditorI18nProvider";
import { activateEditorLocale } from "@/i18n/i18n";
import { useEditorLocaleStore } from "@/store/editor-locale";

describe("LanguageSwitcher", () => {
  beforeEach(async () => {
    await act(async () => {
      await activateEditorLocale("en");
    });
    useEditorLocaleStore.setState({ locale: "en" });
  });

  // Regression: DropdownMenuLabel maps to Base UI's Menu.GroupLabel, which throws
  // "MenuGroupRootContext is missing" unless wrapped in a Menu.Group. Opening the
  // menu must not throw and must show the label + the Spanish option.
  it("opens without a MenuGroupRootContext error and lists locales", async () => {
    const user = userEvent.setup();
    render(
      <EditorI18nProvider>
        <LanguageSwitcher />
      </EditorI18nProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Editor language" }));
    expect(await screen.findByText("Editor language")).toBeInTheDocument();
    expect(screen.getByText("Español")).toBeInTheDocument();
    expect(screen.getByText("English")).toBeInTheDocument();
  });

  it("switching to Español updates the editor-locale store", async () => {
    const user = userEvent.setup();
    render(
      <EditorI18nProvider>
        <LanguageSwitcher />
      </EditorI18nProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Editor language" }));
    await user.click(await screen.findByText("Español"));
    expect(useEditorLocaleStore.getState().locale).toBe("es");
  });
});
