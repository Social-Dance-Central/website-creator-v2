import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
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
      expect(screen.getByText("Honeypot Field")).toBeInTheDocument();
      expect(screen.getByText("Time-based Check")).toBeInTheDocument();
    });

    it("shows minimum time input when time-check is enabled", () => {
      setup({ spamProtection: { enableTimeCheck: true, minimumTime: 3 } });
      expect(screen.getByText("Minimum Time (seconds)")).toBeInTheDocument();
    });

    it("hides minimum time input when time-check is disabled", () => {
      setup({ spamProtection: { enableTimeCheck: false } });
      expect(screen.queryByText("Minimum Time (seconds)")).not.toBeInTheDocument();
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
  });
});
