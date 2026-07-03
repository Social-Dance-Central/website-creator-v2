/**
 * CountdownEditor tests.
 *
 * Pure UI component — no mocks needed.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CountdownEditor from "../CountdownEditor";

// ── Helpers ────────────────────────────────────────────────────────────────

function setup(content: Record<string, unknown> = {}) {
  const onContentChange = vi.fn();
  render(
    <CountdownEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
    />,
  );
  return { onContentChange };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("CountdownEditor", () => {
  describe("rendering", () => {
    it("renders the Target Date label and input", () => {
      setup();
      expect(screen.getByLabelText("Target Date")).toBeInTheDocument();
    });

    it("renders the Target Time label and input", () => {
      setup();
      expect(screen.getByLabelText("Target Time")).toBeInTheDocument();
    });

    it("renders the Expired Message textarea", () => {
      setup();
      expect(screen.getByLabelText("Expired Message")).toBeInTheDocument();
    });

    it("renders the Display Style radio group", () => {
      setup();
      expect(screen.getByText("Display Style")).toBeInTheDocument();
    });

    it("renders all six display style options", () => {
      setup();
      // base-ui RadioGroup renders visible label text nodes
      expect(screen.getByText("Cards")).toBeInTheDocument();
      expect(screen.getByText("Simple")).toBeInTheDocument();
      expect(screen.getByText("Flip")).toBeInTheDocument();
      expect(screen.getByText("Minimal")).toBeInTheDocument();
      expect(screen.getByText("Circles")).toBeInTheDocument();
      expect(screen.getByText("Underline")).toBeInTheDocument();
    });

    it("renders all three alignment options", () => {
      setup();
      expect(screen.getByText("Left")).toBeInTheDocument();
      expect(screen.getByText("Center")).toBeInTheDocument();
      expect(screen.getByText("Right")).toBeInTheDocument();
    });

    it("defaults Expired Message to 'Event Started!'", () => {
      setup();
      expect(screen.getByDisplayValue("Event Started!")).toBeInTheDocument();
    });

    it("shows 'defaults to midnight' hint for time input", () => {
      setup();
      expect(
        screen.getByText(/defaults to midnight/i),
      ).toBeInTheDocument();
    });
  });

  describe("target date editing", () => {
    it("calls onContentChange with countdownTargetDate when date input changes", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ countdownTargetDate: "" });
      const dateInput = screen.getByLabelText("Target Date");
      await user.type(dateInput, "2027-01-01");
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ countdownTargetDate: expect.stringContaining("2027") }),
      );
    });
  });

  describe("expired message editing", () => {
    it("calls onContentChange with countdownExpiredText when typed into", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ countdownExpiredText: "" });
      const textarea = screen.getByLabelText("Expired Message");
      await user.type(textarea, "Now live!");
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ countdownExpiredText: expect.stringContaining("N") }),
      );
    });
  });

  describe("display style selection", () => {
    it("calls onContentChange with countdownStyle=flip when Flip label is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ countdownStyle: "cards" });
      await user.click(screen.getByText("Flip"));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ countdownStyle: "flip" }),
      );
    });

    it("calls onContentChange with countdownStyle=circles when Circles label is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ countdownStyle: "cards" });
      await user.click(screen.getByText("Circles"));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ countdownStyle: "circles" }),
      );
    });
  });

  describe("alignment selection", () => {
    it("calls onContentChange with countdownAlignment=left when Left label is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ countdownAlignment: "center" });
      await user.click(screen.getByText("Left"));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ countdownAlignment: "left" }),
      );
    });

    it("calls onContentChange with countdownAlignment=right when Right label is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ countdownAlignment: "center" });
      await user.click(screen.getByText("Right"));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ countdownAlignment: "right" }),
      );
    });
  });

  describe("content value rendering", () => {
    it("renders the stored target date value in the date input", () => {
      setup({ countdownTargetDate: "2027-06-15" });
      expect(screen.getByDisplayValue("2027-06-15")).toBeInTheDocument();
    });

    it("renders the stored target time value", () => {
      setup({ countdownTargetTime: "18:30" });
      expect(screen.getByDisplayValue("18:30")).toBeInTheDocument();
    });

    it("renders the stored expired text", () => {
      setup({ countdownExpiredText: "Party has started!" });
      expect(screen.getByDisplayValue("Party has started!")).toBeInTheDocument();
    });
  });
});
