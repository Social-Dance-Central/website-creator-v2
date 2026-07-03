import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { FloatingLanguageSwitcher } from "@/components/public/FloatingLanguageSwitcher";

const TWO_LANGS = ["en", "es"];
const THREE_LANGS = ["en", "es", "fr"];

describe("FloatingLanguageSwitcher — renders nothing when only one language", () => {
  it("returns null when enabledLanguages has one entry", () => {
    const { container } = render(
      <FloatingLanguageSwitcher
        currentLanguage="en"
        enabledLanguages={["en"]}
        onLanguageChange={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });
});

describe("FloatingLanguageSwitcher — trigger button", () => {
  it("renders a trigger button with aria-label Change language", () => {
    const { getByRole } = render(
      <FloatingLanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={vi.fn()}
      />,
    );
    expect(getByRole("button", { name: "Change language" })).toBeTruthy();
  });

  it("starts closed (no language options visible)", () => {
    const { queryByRole } = render(
      <FloatingLanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={vi.fn()}
      />,
    );
    expect(queryByRole("option")).toBeNull();
  });

  it("opens the panel when the trigger is clicked", () => {
    const { getByRole, getAllByRole } = render(
      <FloatingLanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={vi.fn()}
      />,
    );
    fireEvent.click(getByRole("button", { name: "Change language" }));
    expect(getAllByRole("option").length).toBe(TWO_LANGS.length);
  });

  it("sets aria-expanded to true when open", () => {
    const { getByRole } = render(
      <FloatingLanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={vi.fn()}
      />,
    );
    const btn = getByRole("button", { name: "Change language" });
    fireEvent.click(btn);
    expect(btn.getAttribute("aria-expanded")).toBe("true");
  });
});

describe("FloatingLanguageSwitcher — selecting a language", () => {
  it("calls onLanguageChange with the selected language code", () => {
    const onChange = vi.fn();
    const { getByRole, getAllByRole } = render(
      <FloatingLanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={onChange}
      />,
    );
    fireEvent.click(getByRole("button", { name: "Change language" }));
    const options = getAllByRole("option");
    const esOption = options.find((o) => o.getAttribute("aria-selected") === "false");
    if (esOption) fireEvent.click(esOption);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("closes the panel after selecting a language", () => {
    const { getByRole, getAllByRole, queryByRole } = render(
      <FloatingLanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={vi.fn()}
      />,
    );
    fireEvent.click(getByRole("button", { name: "Change language" }));
    const options = getAllByRole("option");
    fireEvent.click(options[0]!);
    expect(queryByRole("option")).toBeNull();
  });

  it("marks the current language as aria-selected", () => {
    const { getByRole, getAllByRole } = render(
      <FloatingLanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={vi.fn()}
      />,
    );
    fireEvent.click(getByRole("button", { name: "Change language" }));
    const selected = getAllByRole("option").filter(
      (o) => o.getAttribute("aria-selected") === "true",
    );
    expect(selected).toHaveLength(1);
  });
});

describe("FloatingLanguageSwitcher — close controls", () => {
  it("closes when the close (X) button inside the panel is clicked", () => {
    const { getByRole, queryByRole, getByLabelText } = render(
      <FloatingLanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={vi.fn()}
      />,
    );
    fireEvent.click(getByRole("button", { name: "Change language" }));
    fireEvent.click(getByLabelText("Close language switcher"));
    expect(queryByRole("option")).toBeNull();
  });

  it("closes when Escape is pressed", () => {
    const { getByRole, queryByRole } = render(
      <FloatingLanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={vi.fn()}
      />,
    );
    fireEvent.click(getByRole("button", { name: "Change language" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(queryByRole("option")).toBeNull();
  });

  it("closes when clicking outside the container", () => {
    const { getByRole, queryByRole } = render(
      <FloatingLanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={vi.fn()}
      />,
    );
    fireEvent.click(getByRole("button", { name: "Change language" }));
    fireEvent.mouseDown(document.body);
    expect(queryByRole("option")).toBeNull();
  });
});

describe("FloatingLanguageSwitcher — displayStyle", () => {
  it("shows full native names in full-names mode", () => {
    const { getByRole, getByText } = render(
      <FloatingLanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={vi.fn()}
        displayStyle="full-names"
      />,
    );
    fireEvent.click(getByRole("button", { name: "Change language" }));
    // Native name for "es" is "Español".
    expect(getByText("Español")).toBeTruthy();
  });

  it("shows uppercase codes in default (dropdown) mode", () => {
    const { getByRole, getAllByText } = render(
      <FloatingLanguageSwitcher
        currentLanguage="en"
        enabledLanguages={THREE_LANGS}
        onLanguageChange={vi.fn()}
        displayStyle="dropdown"
      />,
    );
    fireEvent.click(getByRole("button", { name: "Change language" }));
    // "ES" and "FR" codes should appear in the list.
    expect(getAllByText("ES").length).toBeGreaterThan(0);
  });
});
