/**
 * FormSection coverage gaps — file field rendering and checkbox-with-options interaction.
 * Complements FormSection.behavior.test.tsx and FormSection.extra.test.tsx.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, screen, waitFor } from "@testing-library/react";
import FormSection from "../FormSection";

afterEach(() => {
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// file field
// ---------------------------------------------------------------------------
describe("FormSection — file field", () => {
  it("renders a 'Choose file' button for a file field", () => {
    const { getByRole } = render(
      <FormSection
        fields={[{ id: "cv", label: "CV", type: "file" }]}
      />,
    );
    expect(getByRole("button", { name: /choose file/i })).toBeTruthy();
  });

  it("renders accepted file types hint when acceptedFileTypes is set", () => {
    const { getByText } = render(
      <FormSection
        fields={[{ id: "cv", label: "CV", type: "file", acceptedFileTypes: ".pdf,.doc" }]}
      />,
    );
    expect(getByText("Accepted: .pdf,.doc")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// checkbox-with-options interaction
// ---------------------------------------------------------------------------
describe("FormSection — checkbox with options interaction", () => {
  it("renders each option as a checkbox label", () => {
    const { getByText } = render(
      <FormSection
        fields={[{ id: "styles", label: "Styles", type: "checkbox", options: ["Salsa", "Bachata"] }]}
      />,
    );
    expect(getByText("Salsa")).toBeTruthy();
    expect(getByText("Bachata")).toBeTruthy();
  });

  it("shows the group label for a checkbox field with options", () => {
    const { getByText } = render(
      <FormSection
        fields={[{ id: "styles", label: "Dance Styles", type: "checkbox", options: ["Salsa"] }]}
      />,
    );
    expect(getByText("Dance Styles")).toBeTruthy();
  });

  it("validates a required checkbox group on submit when nothing is selected", async () => {
    render(
      <FormSection
        fields={[{ id: "styles", label: "Styles", type: "checkbox", required: true, options: ["Salsa", "Bachata"] }]}
        spamProtection={{ enableHoneypot: false, enableTimeCheck: false }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Styles is required")).toBeTruthy();
  });

  it("does not show a validation error after checking at least one option", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));

    render(
      <FormSection
        fields={[{ id: "styles", label: "Styles", type: "checkbox", required: true, options: ["Salsa", "Bachata"] }]}
        spamProtection={{ enableHoneypot: false, enableTimeCheck: false }}
      />,
    );
    // Check the first option
    const checkboxes = screen.getAllByRole("checkbox");
    fireEvent.click(checkboxes[0]!);
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() => {
      expect(screen.queryByText("Styles is required")).toBeNull();
    });
  });
});

// ---------------------------------------------------------------------------
// phone field renders tel input
// ---------------------------------------------------------------------------
describe("FormSection — phone field", () => {
  it("renders a tel input for a phone field", () => {
    const { container } = render(
      <FormSection fields={[{ id: "phone", label: "Phone", type: "phone" }]} />,
    );
    expect(container.querySelector('input[type="tel"]')).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// textarea field updates and persists value
// ---------------------------------------------------------------------------
describe("FormSection — textarea field", () => {
  it("renders a textarea for a textarea field", () => {
    const { container } = render(
      <FormSection fields={[{ id: "notes", label: "Notes", type: "textarea" }]} />,
    );
    expect(container.querySelector("textarea")).toBeTruthy();
  });

  it("accepts user input in the textarea", () => {
    const { container } = render(
      <FormSection fields={[{ id: "notes", label: "Notes", type: "textarea" }]} />,
    );
    const textarea = container.querySelector("textarea")!;
    fireEvent.change(textarea, { target: { value: "Hello world" } });
    expect((textarea as HTMLTextAreaElement).value).toBe("Hello world");
  });
});
