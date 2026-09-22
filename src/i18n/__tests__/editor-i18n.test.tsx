import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { useTranslation } from "react-i18next";
import { activateEditorLocale, i18nextEditor } from "@/i18n/i18n";
import { EditorI18nProvider } from "@/i18n/EditorI18nProvider";
import { useEditorLocaleStore } from "@/store/editor-locale";
import { isEditorLocale } from "@/i18n/config";

function Probe() {
  const { t } = useTranslation("editor");
  return <span data-testid="label">{t("Save")}</span>;
}

describe("editor i18n", () => {
  beforeEach(async () => {
    // Reset to English between tests (activation is a global singleton).
    await act(async () => {
      await activateEditorLocale("en");
    });
    useEditorLocaleStore.setState({ locale: "en" });
  });

  it("renders source English by default", () => {
    render(<Probe />);
    expect(screen.getByTestId("label")).toHaveTextContent("Save");
  });

  it("lazy-loads and swaps to Spanish on activation", async () => {
    await act(async () => {
      await activateEditorLocale("es");
    });
    render(<Probe />);
    expect(screen.getByTestId("label")).toHaveTextContent("Guardar");
    expect(i18nextEditor.language).toBe("es");
  });

  it("EditorI18nProvider follows the locale store", async () => {
    render(
      <EditorI18nProvider>
        <Probe />
      </EditorI18nProvider>,
    );
    expect(screen.getByTestId("label")).toHaveTextContent("Save");
    await act(async () => {
      useEditorLocaleStore.getState().setLocale("es");
      // let the provider effect + lazy import resolve
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(screen.getByTestId("label")).toHaveTextContent("Guardar");
  });

  it("store ignores unsupported locale codes", () => {
    useEditorLocaleStore.getState().setLocale("zz");
    expect(useEditorLocaleStore.getState().locale).toBe("en");
    expect(isEditorLocale("zz")).toBe(false);
    expect(isEditorLocale("es")).toBe(true);
  });
});
