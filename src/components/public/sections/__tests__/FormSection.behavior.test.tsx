import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, waitFor, act, screen } from "@testing-library/react";
import FormSection from "../FormSection";
import { PublicLanguageProvider } from "@/components/public/PublicLanguageContext";
import type { FormField } from "@/types";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const BASIC_FIELDS: FormField[] = [
  { id: "name", label: "Name", type: "text", required: true },
  { id: "email", label: "Email", type: "email", required: true },
];

describe("FormSection — renders form elements", () => {
  it("renders the form title when provided", () => {
    const { getByRole } = render(
      <FormSection formTitle="Contact Us" fields={BASIC_FIELDS} />,
    );
    expect(getByRole("heading", { name: "Contact Us" })).toBeTruthy();
  });

  it("renders the form description when provided", () => {
    const { getByText } = render(
      <FormSection
        formTitle="Form"
        formDescription="Please fill in the form below."
        fields={BASIC_FIELDS}
      />,
    );
    expect(getByText("Please fill in the form below.")).toBeTruthy();
  });

  it("renders the empty state message when no fields are provided", () => {
    const { getByText } = render(<FormSection fields={[]} />);
    expect(getByText("No form fields added yet")).toBeTruthy();
  });

  it("renders a submit button with the default label", () => {
    const { getByRole } = render(<FormSection fields={BASIC_FIELDS} />);
    expect(getByRole("button", { name: "Submit" })).toBeTruthy();
  });

  it("renders a submit button with a custom label", () => {
    const { getByRole } = render(
      <FormSection fields={BASIC_FIELDS} submitLabel="Send Message" />,
    );
    expect(getByRole("button", { name: "Send Message" })).toBeTruthy();
  });

  it("renders all field types without errors", () => {
    const allFields: FormField[] = [
      { id: "name", label: "Full Name", type: "text", required: true },
      { id: "email", label: "Email", type: "email", required: true },
      { id: "phone", label: "Phone", type: "phone" },
      { id: "notes", label: "Notes", type: "textarea" },
      { id: "level", label: "Level", type: "select", options: ["Beginner", "Intermediate"] },
      { id: "dob", label: "Date of Birth", type: "date" },
      { id: "agree", label: "I agree", type: "checkbox" },
      { id: "styles", label: "Styles", type: "checkbox", required: true, options: ["Bachata", "Salsa"] },
    ];
    const { container } = render(<FormSection fields={allFields} />);
    expect(container.querySelector("form")).toBeTruthy();
  });
});

describe("FormSection — required field validation", () => {
  it("shows error messages for empty required fields on submit", async () => {
    render(
      <FormSection
        fields={BASIC_FIELDS}
        spamProtection={{ enableHoneypot: false, enableTimeCheck: false }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Name is required")).toBeTruthy();
    expect(await screen.findByText("Email is required")).toBeTruthy();
  });

  it("shows error for required checkbox group when nothing is checked", async () => {
    render(
      <FormSection
        fields={[
          {
            id: "styles",
            label: "Styles",
            type: "checkbox",
            required: true,
            options: ["Bachata", "Salsa"],
          },
        ]}
        spamProtection={{ enableHoneypot: false, enableTimeCheck: false }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Styles is required")).toBeTruthy();
  });

  it("does not show a required-field error for an optional field left empty", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }),
    );

    render(
      <FormSection
        fields={[
          { id: "name", label: "Name", type: "text", required: true },
          { id: "notes", label: "Notes", type: "textarea" },
        ]}
        spamProtection={{ enableHoneypot: false, enableTimeCheck: false }}
      />,
    );

    // Fill required field using placeholder query (label text accessible via placeholder)
    fireEvent.change(screen.getByPlaceholderText("Name"), {
      target: { value: "Alice" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() => {
      expect(screen.queryByText("Notes is required")).toBeNull();
    });
  });
});

describe("FormSection — spam protection: time check", () => {
  it("blocks submission and shows error when submitted before minimumTime has elapsed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // Pin time so loadTimeRef.current and the check both use the same fake Date.now()
    vi.setSystemTime(new Date("2026-07-01T12:00:00Z"));

    render(
      <FormSection
        fields={[{ id: "name", label: "Name", type: "text", required: true }]}
        spamProtection={{ enableHoneypot: false, enableTimeCheck: true, minimumTime: 10 }}
      />,
    );

    // Fill the required field
    fireEvent.change(screen.getByPlaceholderText("Name"), {
      target: { value: "Bob" },
    });

    // Advance only 2 s — below the 10 s minimum
    act(() => { vi.advanceTimersByTime(2000); });

    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    });

    expect(
      await screen.findByText("Please take a moment to complete the form."),
    ).toBeTruthy();

    vi.useRealTimers();
  });
});

describe("FormSection — successful submission", () => {
  it("shows the success message after a successful submission", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }),
    );

    render(
      <FormSection
        fields={[{ id: "name", label: "Name", type: "text", required: true }]}
        successMessage="Thank you!"
        spamProtection={{ enableHoneypot: false, enableTimeCheck: false }}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText("Name"), {
      target: { value: "Carol" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    expect(await screen.findByText("Thank you!")).toBeTruthy();
  });

  it("shows the Submit Another Response button after a successful submission", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }),
    );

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

    expect(
      await screen.findByRole("button", { name: "Submit Another Response" }),
    ).toBeTruthy();
  });

  it("returns to the form when Submit Another Response is clicked", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }),
    );

    render(
      <FormSection
        fields={[{ id: "name", label: "Name", type: "text", required: true }]}
        spamProtection={{ enableHoneypot: false, enableTimeCheck: false }}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText("Name"), {
      target: { value: "Eve" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    const resetBtn = await screen.findByRole("button", { name: "Submit Another Response" });
    fireEvent.click(resetBtn);

    expect(screen.getByRole("button", { name: "Submit" })).toBeTruthy();
  });

  it("uses the editor-provided resetLabel for the post-submit button", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }),
    );

    render(
      <FormSection
        fields={[{ id: "name", label: "Name", type: "text", required: true }]}
        resetLabel="Enviar otra"
        spamProtection={{ enableHoneypot: false, enableTimeCheck: false }}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText("Name"), { target: { value: "Fay" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    expect(await screen.findByRole("button", { name: "Enviar otra" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Submit Another Response" })).toBeNull();
  });

  it("falls back to the page-language built-in label when resetLabel is blank", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }),
    );

    render(
      <PublicLanguageProvider value="es">
        <FormSection
          fields={[{ id: "name", label: "Name", type: "text", required: true }]}
          resetLabel="   "
          spamProtection={{ enableHoneypot: false, enableTimeCheck: false }}
        />
      </PublicLanguageProvider>,
    );

    fireEvent.change(screen.getByPlaceholderText("Name"), { target: { value: "Gil" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    expect(await screen.findByRole("button", { name: "Enviar otra respuesta" })).toBeTruthy();
  });
});

describe("FormSection — failed submission", () => {
  it("shows a network error message when fetch rejects", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Network down")));

    render(
      <FormSection
        fields={[{ id: "name", label: "Name", type: "text", required: true }]}
        spamProtection={{ enableHoneypot: false, enableTimeCheck: false }}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText("Name"), {
      target: { value: "Frank" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    expect(await screen.findByText("Network error. Please try again.")).toBeTruthy();
  });

  it("ends a request that never answers with a translated timeout message after ~20 s", async () => {
    vi.useFakeTimers();
    // A fetch that only settles when its signal aborts (a stalled mobile connection).
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => { reject(new DOMException("aborted", "AbortError")); });
    }));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <PublicLanguageProvider value="es">
        <FormSection
          fields={[{ id: "name", label: "Name", type: "text", required: true }]}
          spamProtection={{ enableHoneypot: false, enableTimeCheck: false }}
        />
      </PublicLanguageProvider>,
    );

    fireEvent.change(screen.getByPlaceholderText("Name"), { target: { value: "Hana" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(19_000); });
    expect(screen.queryByText(/ha tardado demasiado/)).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(1_500); });
    expect(screen.getByText(/ha tardado demasiado/)).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("shows a submission failure message when the server returns a non-ok response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }),
    );

    render(
      <FormSection
        fields={[{ id: "name", label: "Name", type: "text", required: true }]}
        spamProtection={{ enableHoneypot: false, enableTimeCheck: false }}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText("Name"), {
      target: { value: "Grace" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    expect(
      await screen.findByText("Submission failed. Please try again."),
    ).toBeTruthy();
  });
});
