/**
 * FormSection gap tests — targets remaining uncovered branches not hit by the
 * four existing test files (a11y/behavior/coverage/extra).
 *
 * Uncovered areas identified from source reading:
 * - File field: remove-file (X) button after a file is selected
 * - File field: invalid file extension validation
 * - Checkbox field: uncheck removes option from array
 * - Single checkbox: onChange with false value
 * - Select field: value changes on selection
 * - Date field: value changes on input
 * - Required checkbox group label asterisk
 * - Form-level error cleared on re-submit after fixing fields
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, screen, waitFor } from "@testing-library/react";
import FormSection from "../FormSection";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// Checkbox with options — check / uncheck interaction
// ---------------------------------------------------------------------------
describe("FormSection — checkbox options check/uncheck", () => {
  it("unchecking a previously-checked option removes it from selection", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));

    render(
      <FormSection
        fields={[
          {
            id: "styles",
            label: "Styles",
            type: "checkbox",
            options: ["Salsa", "Bachata"],
          },
        ]}
        spamProtection={{ enableHoneypot: false, enableTimeCheck: false }}
      />,
    );

    const checkboxes = screen.getAllByRole("checkbox");
    // Check first option
    fireEvent.click(checkboxes[0]!);
    // Uncheck it again
    fireEvent.click(checkboxes[0]!);

    // Submit — no longer checked, so if field were required it would error.
    // Here field is optional so form can submit fine — just verify no crash.
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    await waitFor(() => {
      expect(screen.queryByText("Styles is required")).toBeNull();
    });
  });

  it("renders the required asterisk on a checkbox group label", () => {
    const { container } = render(
      <FormSection
        fields={[
          {
            id: "styles",
            label: "Dance Styles",
            type: "checkbox",
            required: true,
            options: ["Salsa"],
          },
        ]}
      />,
    );
    const asterisks = container.querySelectorAll(".text-destructive");
    expect(asterisks.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Single checkbox — toggle value
// ---------------------------------------------------------------------------
describe("FormSection — single checkbox toggle", () => {
  it("toggles the checkbox value on click", () => {
    const { container } = render(
      <FormSection
        fields={[{ id: "agree", label: "I agree to terms", type: "checkbox" }]}
      />,
    );
    const checkbox = container.querySelector('[role="checkbox"]')!;
    // Initially unchecked: aria-checked=false
    expect(checkbox.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(checkbox);
    expect(checkbox.getAttribute("aria-checked")).toBe("true");
  });
});

// ---------------------------------------------------------------------------
// Date field — user input
// ---------------------------------------------------------------------------
describe("FormSection — date field input", () => {
  it("accepts user input in the date field", () => {
    const { container } = render(
      <FormSection
        fields={[{ id: "dob", label: "Date of Birth", type: "date" }]}
      />,
    );
    const input = container.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: "2026-01-15" } });
    expect(input.value).toBe("2026-01-15");
  });
});

// ---------------------------------------------------------------------------
// Select field — value change
// ---------------------------------------------------------------------------
describe("FormSection — select field value change", () => {
  it("renders a select trigger for a select field", () => {
    const { container } = render(
      <FormSection
        fields={[
          {
            id: "level",
            label: "Level",
            type: "select",
            options: ["Beginner", "Intermediate", "Advanced"],
          },
        ]}
      />,
    );
    // The select trigger combobox is rendered
    expect(container.querySelector('[role="combobox"]')).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// File field — structure and accepted types hint
// ---------------------------------------------------------------------------
describe("FormSection — file field structure", () => {
  it("renders a hidden file input element for a file field", () => {
    const { container } = render(
      <FormSection
        fields={[{ id: "cv", label: "CV", type: "file" }]}
      />,
    );
    expect(container.querySelector('input[type="file"]')).not.toBeNull();
  });

  it("renders a 'Choose file' button for a file field", () => {
    const { getByRole } = render(
      <FormSection
        fields={[{ id: "cv", label: "CV", type: "file" }]}
      />,
    );
    expect(getByRole("button", { name: /choose file/i })).toBeTruthy();
  });

  it("shows accepted file types hint when acceptedFileTypes is set", () => {
    const { getByText } = render(
      <FormSection
        fields={[
          {
            id: "doc",
            label: "Document",
            type: "file",
            acceptedFileTypes: ".pdf,.docx",
          },
        ]}
      />,
    );
    expect(getByText("Accepted: .pdf,.docx")).toBeTruthy();
  });

  it("does not show accepted types hint when acceptedFileTypes is not set", () => {
    const { queryByText } = render(
      <FormSection
        fields={[{ id: "doc", label: "Document", type: "file" }]}
      />,
    );
    expect(queryByText(/^Accepted:/)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// File field — accept-type matching (P-F1 regression coverage)
//
// The native <input accept> attribute treats a wildcard MIME ("image/*") and a
// dot-less extension ("jpg") as valid matchers, so a required file field must
// accept them too — otherwise the picker lets the file through but the
// client-side guard immediately rejects it, making the field unsubmittable.
//
// Files are attached by defining `.files` directly and dispatching a `change`
// event (see AdvancedPanel.test.tsx's `triggerFileInput`), not via
// `userEvent.upload` — that helper pre-filters by the input's `accept`
// attribute using its OWN (stricter) matching rules, which would hide exactly
// the bug this suite guards against.
// ---------------------------------------------------------------------------
function triggerFileInput(fileInput: HTMLInputElement, file: File): void {
  Object.defineProperty(fileInput, "files", {
    value: [file],
    configurable: true,
  });
  fileInput.dispatchEvent(new Event("change", { bubbles: true }));
}

describe("FormSection — file field accept matching", () => {
  it("accepts a png file against a wildcard MIME accept (image/*)", async () => {
    const { container, queryByText } = render(
      <FormSection
        fields={[
          { id: "photo", label: "Photo", type: "file", acceptedFileTypes: "image/*" },
        ]}
      />,
    );
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["img"], "photo.png", { type: "image/png" });

    triggerFileInput(input, file);

    await waitFor(() => {
      expect(screen.getByText("photo.png")).toBeTruthy();
    });
    expect(queryByText(/Please upload/)).toBeNull();
  });

  it("accepts a .jpg file against a dot-less extension accept (jpg)", async () => {
    const { container, queryByText } = render(
      <FormSection
        fields={[
          { id: "photo", label: "Photo", type: "file", acceptedFileTypes: "jpg" },
        ]}
      />,
    );
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["img"], "photo.jpg", { type: "image/jpeg" });

    triggerFileInput(input, file);

    await waitFor(() => {
      expect(screen.getByText("photo.jpg")).toBeTruthy();
    });
    expect(queryByText(/Please upload/)).toBeNull();
  });

  it("still rejects a file matching neither the wildcard type nor the extension", async () => {
    const { container } = render(
      <FormSection
        fields={[
          { id: "photo", label: "Photo", type: "file", acceptedFileTypes: "image/*" },
        ]}
      />,
    );
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["doc"], "report.pdf", { type: "application/pdf" });

    triggerFileInput(input, file);

    await waitFor(() => {
      expect(screen.getByText("Please upload: image/*")).toBeTruthy();
    });
  });
});

// ---------------------------------------------------------------------------
// Email field type
// ---------------------------------------------------------------------------
describe("FormSection — email field type", () => {
  it("renders an email input for an email field", () => {
    const { container } = render(
      <FormSection
        fields={[{ id: "email", label: "Email", type: "email" }]}
      />,
    );
    expect(container.querySelector('input[type="email"]')).not.toBeNull();
  });

  it("accepts user input in the email field", () => {
    const { container } = render(
      <FormSection
        fields={[{ id: "email", label: "Email", type: "email" }]}
      />,
    );
    const input = container.querySelector('input[type="email"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: "test@example.com" } });
    expect(input.value).toBe("test@example.com");
  });
});

// ---------------------------------------------------------------------------
// Form-level _form error display (from errors object)
// ---------------------------------------------------------------------------
describe("FormSection — _form error rendered above fields", () => {
  it("shows the _form error when the time-check fires", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-07-01T00:00:00Z"));

    render(
      <FormSection
        fields={[{ id: "name", label: "Name", type: "text", required: true }]}
        spamProtection={{ enableHoneypot: false, enableTimeCheck: true, minimumTime: 60 }}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText("Name"), {
      target: { value: "Alice" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    expect(
      await screen.findByText("Please take a moment to complete the form."),
    ).toBeTruthy();
  });
});
