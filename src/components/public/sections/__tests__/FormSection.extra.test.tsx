/**
 * Additional FormSection tests — covers uncovered field-type branches:
 * select, date, single-checkbox, and honeypot spam protection.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, screen, waitFor } from "@testing-library/react";
import FormSection from "../FormSection";

afterEach(() => {
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// Tests — select field
// ---------------------------------------------------------------------------
describe("FormSection — select field", () => {
  it("renders a select trigger for a select field", () => {
    const { getByRole } = render(
      <FormSection
        fields={[{ id: "level", label: "Level", type: "select", options: ["Beginner", "Advanced"] }]}
      />,
    );
    expect(getByRole("combobox")).toBeTruthy();
  });

  it("shows a validation error for a required select field left empty", async () => {
    render(
      <FormSection
        fields={[{ id: "level", label: "Level", type: "select", required: true, options: ["Beginner"] }]}
        spamProtection={{ enableHoneypot: false, enableTimeCheck: false }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Level is required")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Tests — date field
// ---------------------------------------------------------------------------
describe("FormSection — date field", () => {
  it("renders a date input for a date field", () => {
    const { container } = render(
      <FormSection
        fields={[{ id: "dob", label: "Date of Birth", type: "date" }]}
      />,
    );
    expect(container.querySelector('input[type="date"]')).toBeTruthy();
  });

  it("renders the Label for a date field", () => {
    const { getByText } = render(
      <FormSection
        fields={[{ id: "dob", label: "Date of Birth", type: "date" }]}
      />,
    );
    expect(getByText("Date of Birth")).toBeTruthy();
  });

  it("shows a validation error for a required date field left empty", async () => {
    render(
      <FormSection
        fields={[{ id: "dob", label: "Date of Birth", type: "date", required: true }]}
        spamProtection={{ enableHoneypot: false, enableTimeCheck: false }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Date of Birth is required")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Tests — single checkbox (no options)
// ---------------------------------------------------------------------------
describe("FormSection — single checkbox (no options)", () => {
  it("renders a single checkbox when the checkbox field has no options", () => {
    const { container } = render(
      <FormSection
        fields={[{ id: "agree", label: "I agree", type: "checkbox" }]}
      />,
    );
    expect(container.querySelector('[role="checkbox"]')).toBeTruthy();
  });

  it("renders the checkbox label inline", () => {
    const { getByText } = render(
      <FormSection
        fields={[{ id: "agree", label: "I agree", type: "checkbox" }]}
      />,
    );
    expect(getByText("I agree")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Tests — honeypot spam protection
// ---------------------------------------------------------------------------
describe("FormSection — honeypot spam protection", () => {
  it("blocks submission and shows no error message when the honeypot field has a value", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
    vi.stubGlobal("fetch", fetchMock);

    const { container } = render(
      <FormSection
        fields={[{ id: "name", label: "Name", type: "text", required: true }]}
        spamProtection={{ enableHoneypot: true, enableTimeCheck: false }}
      />,
    );

    // Fill the visible required field
    fireEvent.change(screen.getByPlaceholderText("Name"), {
      target: { value: "Bot" },
    });

    // Fill the hidden honeypot field (aria-hidden, positioned off-screen)
    const honeypotInput = container.querySelector('input[name="website_url"]');
    fireEvent.change(honeypotInput!, { target: { value: "http://spam.com" } });

    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    // fetch should NOT have been called — the honeypot silently blocks submission
    await waitFor(() => {
      expect(fetchMock).not.toHaveBeenCalled();
    });
    // No success state either
    expect(screen.queryByRole("button", { name: "Submit Another Response" })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Tests — form-level error display
// ---------------------------------------------------------------------------
describe("FormSection — form-level error display", () => {
  it("shows the form-level error from time check above the fields", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-07-01T12:00:00Z"));

    render(
      <FormSection
        fields={[{ id: "name", label: "Name", type: "text", required: true }]}
        spamProtection={{ enableHoneypot: false, enableTimeCheck: true, minimumTime: 30 }}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText("Name"), {
      target: { value: "Carol" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    expect(
      await screen.findByText("Please take a moment to complete the form."),
    ).toBeTruthy();

    vi.useRealTimers();
  });
});

// ---------------------------------------------------------------------------
// Tests — required asterisk
// ---------------------------------------------------------------------------
describe("FormSection — required field marker", () => {
  it("renders a required asterisk (*) for required text fields", () => {
    const { container } = render(
      <FormSection fields={[{ id: "name", label: "Name", type: "text", required: true }]} />,
    );
    const asterisk = container.querySelector(".text-destructive");
    expect(asterisk).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Tests — isSubmitting state
// ---------------------------------------------------------------------------
describe("FormSection — submitting state", () => {
  it("disables the submit button while submitting", async () => {
    // fetch never resolves → component stays in submitting state
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));

    render(
      <FormSection
        fields={[{ id: "name", label: "Name", type: "text", required: true }]}
        spamProtection={{ enableHoneypot: false, enableTimeCheck: false }}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText("Name"), {
      target: { value: "Dave" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() => {
      const btn = screen.getByRole("button", { name: /Submitting/i });
      expect(btn).toBeDisabled();
    });
  });
});
