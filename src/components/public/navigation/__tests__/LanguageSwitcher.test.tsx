import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { LanguageSwitcher } from "@/components/public/navigation/LanguageSwitcher";

const TWO_LANGS = ["en", "es"];
const THREE_LANGS = ["en", "es", "fr"];

describe("LanguageSwitcher — renders nothing when only one language", () => {
  it("returns null when enabledLanguages has one entry", () => {
    const { container } = render(
      <LanguageSwitcher
        currentLanguage="en"
        enabledLanguages={["en"]}
        onLanguageChange={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });
});

describe("LanguageSwitcher — dropdown style (default)", () => {
  it("renders the trigger button with an aria-label", () => {
    const { getByRole } = render(
      <LanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={vi.fn()}
      />,
    );
    expect(getByRole("button", { name: "Select language" })).toBeTruthy();
  });

  it("opens the language list when the trigger is clicked", () => {
    const { getByRole, getByLabelText } = render(
      <LanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={vi.fn()}
      />,
    );
    fireEvent.click(getByRole("button", { name: "Select language" }));
    expect(getByLabelText("Language options")).toBeTruthy();
  });

  it("calls onLanguageChange with the selected language code", () => {
    const onChange = vi.fn();
    const { getByRole, getByText } = render(
      <LanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={onChange}
      />,
    );
    fireEvent.click(getByRole("button", { name: "Select language" }));
    // Español is the native name for "es"
    fireEvent.click(getByText("Español"));
    expect(onChange).toHaveBeenCalledWith("es");
  });

  it("closes the dropdown after a language is selected", () => {
    const { getByRole, getByText, queryByLabelText } = render(
      <LanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={vi.fn()}
      />,
    );
    fireEvent.click(getByRole("button", { name: "Select language" }));
    fireEvent.click(getByText("Español"));
    expect(queryByLabelText("Language options")).toBeNull();
  });

  it("marks the currently active language as aria-selected", () => {
    const { getByRole, getAllByRole } = render(
      <LanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={vi.fn()}
      />,
    );
    fireEvent.click(getByRole("button", { name: "Select language" }));
    const options = getAllByRole("option");
    const activeOption = options.find(
      (o) => o.getAttribute("aria-selected") === "true",
    );
    expect(activeOption).toBeTruthy();
  });
});

describe("LanguageSwitcher — flags-only style", () => {
  it("renders a button per language in flags-only mode", () => {
    const { getAllByRole } = render(
      <LanguageSwitcher
        currentLanguage="en"
        enabledLanguages={THREE_LANGS}
        onLanguageChange={vi.fn()}
        displayStyle="flags-only"
      />,
    );
    // Each flag is a button
    expect(getAllByRole("button")).toHaveLength(THREE_LANGS.length);
  });

  it("calls onLanguageChange with the clicked language code in flags-only mode", () => {
    const onChange = vi.fn();
    const { getByLabelText } = render(
      <LanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={onChange}
        displayStyle="flags-only"
      />,
    );
    // aria-label for "es" is "Spanish"
    fireEvent.click(getByLabelText("Spanish"));
    expect(onChange).toHaveBeenCalledWith("es");
  });
});

describe("LanguageSwitcher — compact style", () => {
  it("renders a single cycle button in compact mode", () => {
    const { getByRole } = render(
      <LanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={vi.fn()}
        displayStyle="compact"
      />,
    );
    expect(getByRole("button", { name: "Change language" })).toBeTruthy();
  });

  it("cycles to the next language when the compact button is clicked", () => {
    const onChange = vi.fn();
    const { getByRole } = render(
      <LanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={onChange}
        displayStyle="compact"
      />,
    );
    fireEvent.click(getByRole("button", { name: "Change language" }));
    expect(onChange).toHaveBeenCalledWith("es");
  });
});

describe("LanguageSwitcher — full-names style", () => {
  it("renders the trigger button with aria-label in full-names mode", () => {
    const { getByRole } = render(
      <LanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={vi.fn()}
        displayStyle="full-names"
      />,
    );
    expect(getByRole("button", { name: "Select language" })).toBeTruthy();
  });

  it("opens the dropdown in full-names mode and shows native language names", () => {
    const { getByRole, getByText } = render(
      <LanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={vi.fn()}
        displayStyle="full-names"
      />,
    );
    fireEvent.click(getByRole("button", { name: "Select language" }));
    expect(getByText("Español")).toBeTruthy();
  });
});

describe("LanguageSwitcher — Escape key closes dropdown", () => {
  it("closes the dropdown when Escape is pressed", () => {
    const { getByRole, queryByLabelText } = render(
      <LanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={vi.fn()}
      />,
    );
    fireEvent.click(getByRole("button", { name: "Select language" }));
    expect(queryByLabelText("Language options")).not.toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(queryByLabelText("Language options")).toBeNull();
  });
});
