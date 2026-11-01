import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import FormEditor from "../FormEditor";

function setup(content: Record<string, unknown> = {}) {
  const onContentChange = vi.fn();
  render(
    <FormEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
    />,
  );
  return { onContentChange };
}

describe("FormEditor", () => {
  describe("initial render", () => {
    it("shows form configuration fields with default values", () => {
      setup();
      expect(screen.getByPlaceholderText("Contact Us")).toBeInTheDocument();
      expect(screen.getByPlaceholderText("notify@example.com")).toBeInTheDocument();
      expect(screen.getByDisplayValue("Submit")).toBeInTheDocument();
    });

    it("shows required-email warning when notification email is empty", () => {
      setup({ notificationEmail: "" });
      expect(screen.getByText(/Required for form submissions to work/i)).toBeInTheDocument();
    });

    it("does not show required-email warning when notification email is set", () => {
      setup({ notificationEmail: "admin@example.com" });
      expect(screen.queryByText(/Required for form submissions to work/i)).not.toBeInTheDocument();
    });

    it("renders existing fields from content", () => {
      setup({
        fields: [
          { id: "f1", label: "Full Name", type: "text", required: true },
          { id: "f2", label: "Email", type: "email", required: false },
        ],
      });
      expect(screen.getByDisplayValue("Full Name")).toBeInTheDocument();
      expect(screen.getByDisplayValue("Email")).toBeInTheDocument();
    });
  });

  describe("field management", () => {
    it("adds a new field when Add Field is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ fields: [] });
      await user.click(screen.getByRole("button", { name: /Add Field/i }));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({
          fields: expect.arrayContaining([
            expect.objectContaining({ type: "text", required: false }),
          ]),
        }),
      );
    });

    it("removes a field when the trash button is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        fields: [{ id: "f1", label: "Name", type: "text", required: false }],
      });
      // The remove button has destructive styling and a Trash2 icon
      const removeBtn = screen.getAllByRole("button").find(
        (b) => b.className.includes("destructive"),
      );
      await user.click(removeBtn!);
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ fields: [] }),
      );
    });

    it("shows options panel for select-type fields", () => {
      setup({
        fields: [{ id: "f1", label: "Picker", type: "select", required: false, options: ["A", "B"] }],
      });
      expect(screen.getByText("Options")).toBeInTheDocument();
      expect(screen.getByDisplayValue("A")).toBeInTheDocument();
      expect(screen.getByDisplayValue("B")).toBeInTheDocument();
    });

    it("shows file type input for file-type fields", () => {
      setup({
        fields: [{ id: "f1", label: "Attach", type: "file", required: false }],
      });
      expect(screen.getByPlaceholderText(".pdf,.doc,.jpg,.png")).toBeInTheDocument();
    });
  });

  describe("form metadata fields", () => {
    it("calls onContentChange with updated formTitle when title changes", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ formTitle: "" });
      const input = screen.getByPlaceholderText("Contact Us");
      await user.type(input, "New Title");
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { formTitle: string };
      expect(lastCall.formTitle).toContain("e"); // last char typed
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ formTitle: expect.stringContaining("N") }),
      );
    });

    it("calls onContentChange with updated submitLabel", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ submitLabel: "" });
      // Start from empty so type gives us the full value
      const input = screen.getByPlaceholderText("Submit");
      await user.type(input, "Go");
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { submitLabel: string };
      expect(lastCall.submitLabel).toContain("o");
    });

    it("calls onContentChange with updated resetLabel", async () => {
      const { onContentChange } = setup({ resetLabel: "" });
      await userEvent.type(screen.getByPlaceholderText("Built-in label in the page language"), "x");
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { resetLabel: string };
      expect(lastCall.resetLabel).toBe("x");
    });

    it("shows email subject field when notification email is filled", () => {
      setup({ notificationEmail: "test@example.com", emailSubject: "" });
      expect(screen.getByPlaceholderText("New Form Submission")).toBeInTheDocument();
    });

    it("hides email subject field when notification email is empty", () => {
      setup({ notificationEmail: "" });
      expect(screen.queryByPlaceholderText("New Form Submission")).not.toBeInTheDocument();
    });
  });

  describe("spam protection", () => {
    it("renders honeypot and time-check labels", () => {
      setup();
      expect(screen.getByText("Honeypot field")).toBeInTheDocument();
      expect(screen.getByText("Time-based check")).toBeInTheDocument();
    });

    it("shows minimum time input when time-check is enabled", () => {
      setup({ spamProtection: { enableTimeCheck: true, minimumTime: 3 } });
      expect(screen.getByText("Minimum time (seconds)")).toBeInTheDocument();
    });

    it("hides minimum time input when time-check is disabled", () => {
      setup({ spamProtection: { enableTimeCheck: false } });
      expect(screen.queryByText("Minimum time (seconds)")).not.toBeInTheDocument();
    });

    it("calls onContentChange with updated spam settings when honeypot switch is toggled", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        fields: [],
        spamProtection: { enableHoneypot: true, enableTimeCheck: true, minimumTime: 3, maxSubmissionsPerHour: 5 },
      });
      // With no fields, the only switches are the two spam-protection ones.
      // Honeypot is first, time-check is second.
      const switches = screen.getAllByRole("switch");
      await user.click(switches[0]!);
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { spamProtection: { enableHoneypot: boolean } };
      expect(lastCall.spamProtection.enableHoneypot).toBe(false);
    });

    it("calls onContentChange with updated minimumTime when the number input changes", () => {
      const { onContentChange } = setup({
        fields: [],
        spamProtection: { enableHoneypot: true, enableTimeCheck: true, minimumTime: 3, maxSubmissionsPerHour: 5 },
      });
      const minTimeInput = screen.getByDisplayValue("3");
      fireEvent.change(minTimeInput, { target: { value: "7" } });
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { spamProtection: { minimumTime: number } };
      expect(lastCall.spamProtection.minimumTime).toBe(7);
    });

    it("calls onContentChange with updated maxSubmissionsPerHour when the number input changes", () => {
      const { onContentChange } = setup({
        fields: [],
        spamProtection: { enableHoneypot: true, enableTimeCheck: true, minimumTime: 3, maxSubmissionsPerHour: 5 },
      });
      const maxInput = screen.getByDisplayValue("5");
      fireEvent.change(maxInput, { target: { value: "10" } });
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { spamProtection: { maxSubmissionsPerHour: number } };
      expect(lastCall.spamProtection.maxSubmissionsPerHour).toBe(10);
    });

    it("calls onContentChange with enableTimeCheck=false when time-check switch is toggled off", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        fields: [],
        spamProtection: { enableHoneypot: true, enableTimeCheck: true, minimumTime: 3, maxSubmissionsPerHour: 5 },
      });
      const switches = screen.getAllByRole("switch");
      // second switch is time-check
      await user.click(switches[1]!);
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { spamProtection: { enableTimeCheck: boolean } };
      expect(lastCall.spamProtection.enableTimeCheck).toBe(false);
    });
  });

  describe("form description textarea", () => {
    it("renders the Description textarea", () => {
      setup({ formDescription: "" });
      expect(screen.getByPlaceholderText("Fill out the form below...")).toBeInTheDocument();
    });

    it("calls onContentChange with updated formDescription when textarea changes", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ formDescription: "" });
      const textarea = screen.getByPlaceholderText("Fill out the form below...");
      await user.type(textarea, "Hello");
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { formDescription: string };
      expect(lastCall.formDescription).toContain("o");
    });
  });

  describe("success message textarea", () => {
    it("renders the Success Message textarea", () => {
      setup({ successMessage: "" });
      expect(screen.getByPlaceholderText("Thank you for your submission!")).toBeInTheDocument();
    });

    it("calls onContentChange with updated successMessage when textarea changes", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ successMessage: "" });
      const textarea = screen.getByPlaceholderText("Thank you for your submission!");
      await user.type(textarea, "Done");
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { successMessage: string };
      expect(lastCall.successMessage).toContain("e");
    });
  });

  describe("field label and type editing", () => {
    it("calls onContentChange with updated label when a field label input changes", () => {
      const { onContentChange } = setup({
        fields: [{ id: "f1", label: "Old", type: "text", required: false }],
      });
      // Use fireEvent.change on the controlled input — userEvent.clear won't
      // reset controlled state since onContentChange drives re-render externally.
      const labelInput = screen.getByDisplayValue("Old");
      fireEvent.change(labelInput, { target: { value: "NewLabel" } });
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { fields: Array<{ label: string }> };
      expect(lastCall.fields[0]?.label).toBe("NewLabel");
    });

    it("calls onContentChange with required=true when the Required switch is toggled on", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        fields: [{ id: "f1", label: "Name", type: "text", required: false }],
      });
      // The only switch visible is the field's Required switch
      const switches = screen.getAllByRole("switch");
      // first switch belongs to the field (before spam-protection switches)
      await user.click(switches[0]!);
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { fields: Array<{ required: boolean }> };
      expect(lastCall.fields[0]?.required).toBe(true);
    });
  });

  describe("option management", () => {
    it("adds an option when Add Option is clicked inside a select field", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        fields: [{ id: "f1", label: "Choice", type: "select", required: false, options: [] }],
      });
      await user.click(screen.getByRole("button", { name: /Add Option/i }));
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { fields: Array<{ options: string[] }> };
      expect(lastCall.fields[0]?.options).toHaveLength(1);
    });

    it("updates an option value when the option input changes", () => {
      const { onContentChange } = setup({
        fields: [{ id: "f1", label: "Choice", type: "select", required: false, options: ["Alpha"] }],
      });
      const optionInput = screen.getByDisplayValue("Alpha");
      fireEvent.change(optionInput, { target: { value: "Beta" } });
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { fields: Array<{ options: string[] }> };
      expect(lastCall.fields[0]?.options?.[0]).toBe("Beta");
    });

    it("removes an option when its X button is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        fields: [{ id: "f1", label: "Choice", type: "select", required: false, options: ["Alpha", "Beta"] }],
      });
      // Options render via ChromeItemList — delete is a red Trash2 bin
      // (text-chrome-danger). DOM order: the field's own remove button, then
      // one trash bin per option ("Alpha" first, "Beta" second).
      const trashBtns = screen.getAllByRole("button").filter((b) =>
        b.className.includes("text-chrome-danger"),
      );
      expect(trashBtns.length).toBe(3);
      await user.click(trashBtns[1]!);
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { fields: Array<{ options: string[] }> };
      expect(lastCall.fields[0]?.options).toHaveLength(1);
    });

    it("shows options panel for checkbox-type fields", () => {
      setup({
        fields: [{ id: "f1", label: "Check", type: "checkbox", required: false, options: ["Yes", "No"] }],
      });
      expect(screen.getByText("Options")).toBeInTheDocument();
      expect(screen.getByDisplayValue("Yes")).toBeInTheDocument();
    });
  });

  describe("option paste handling", () => {
    it("splits multi-line paste into separate options", () => {
      const { onContentChange } = setup({
        fields: [{ id: "f1", label: "Choice", type: "select", required: false, options: ["Placeholder"] }],
      });
      const optionInput = screen.getByDisplayValue("Placeholder");
      // fireEvent.paste with a clipboardData stub — jsdom doesn't have ClipboardEvent
      fireEvent.paste(optionInput, {
        clipboardData: {
          getData: () => "Line1\nLine2\nLine3",
        },
      });
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { fields: Array<{ options: string[] }> };
      expect(lastCall.fields[0]?.options).toHaveLength(3);
      expect(lastCall.fields[0]?.options).toContain("Line1");
    });

    it("handles single-line paste without splitting (stays as one option)", () => {
      const { onContentChange } = setup({
        fields: [{ id: "f1", label: "Choice", type: "select", required: false, options: ["Old"] }],
      });
      const optionInput = screen.getByDisplayValue("Old");
      fireEvent.paste(optionInput, {
        clipboardData: {
          getData: () => "SingleLine",
        },
      });
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { fields: Array<{ options: string[] }> };
      // Single-line paste keeps exactly one option and inserts the pasted text
      expect(lastCall.fields[0]?.options).toHaveLength(1);
      expect(lastCall.fields[0]?.options?.[0]).toContain("SingleLine");
    });
  });
});
