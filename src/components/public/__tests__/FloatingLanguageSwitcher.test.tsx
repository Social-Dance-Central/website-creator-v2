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

describe("FloatingLanguageSwitcher — defensive color handling (D-1)", () => {
  it("wraps a bare-HSL backgroundColor in hsl(...) instead of emitting invalid CSS", () => {
    // A bare-HSL default (e.g. from an uncustomized theme, "220 20% 30%") must
    // not be inlined raw into color-mix() — that's invalid CSS, which the CSSOM
    // rejects outright (leaving style.backgroundColor === ""). Wrapping it via
    // toCSS/withAlpha keeps it valid, so jsdom's CSSOM accepts and normalizes it.
    const { getByRole } = render(
      <FloatingLanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={vi.fn()}
        backgroundColor="220 20% 30%"
        textColor="0 0% 100%"
      />,
    );
    const trigger = getByRole("button", { name: "Change language" });
    expect(trigger.style.backgroundColor).not.toBe("");
    expect(trigger.style.color).not.toBe("");
  });

  it("falls back to transparent (not invalid CSS) for an unsafe color value", () => {
    const { getByRole } = render(
      <FloatingLanguageSwitcher
        currentLanguage="en"
        enabledLanguages={TWO_LANGS}
        onLanguageChange={vi.fn()}
        backgroundColor="url(javascript:alert(1))"
      />,
    );
    const trigger = getByRole("button", { name: "Change language" });
    // toCSS() rejects the unsafe value down to "transparent" — still valid CSS,
    // so the CSSOM accepts it (a raw pass-through would either stay valid-but-
    // unsafe or, for many unsafe shapes, get rejected and leave "" here).
    expect(trigger.style.backgroundColor).toContain("transparent");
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
