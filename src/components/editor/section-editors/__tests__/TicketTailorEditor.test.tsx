/**
 * TicketTailorEditor tests.
 *
 * The shortcode textarea is locally buffered (debounced 500 ms). Debounce
 * tests use vi.useFakeTimers + fireEvent (not userEvent, which conflicts with
 * fake timers in this setup).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import TicketTailorEditor from "../TicketTailorEditor";

function setup(content: Record<string, unknown> = {}) {
  const onContentChange = vi.fn();
  render(
    <TicketTailorEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
    />,
  );
  return { onContentChange };
}

describe("TicketTailorEditor", () => {
  describe("initial render", () => {
    it("shows the embed code textarea", () => {
      setup();
      expect(
        screen.getByPlaceholderText(/Paste your TicketTailor shortcode/i),
      ).toBeInTheDocument();
    });

    it("shows the info alert with instructions", () => {
      setup();
      expect(screen.getByText(/Paste your TicketTailor embed code/i)).toBeInTheDocument();
    });

    it("shows alignment radio buttons", () => {
      setup();
      expect(screen.getByRole("radio", { name: /Original/i })).toBeInTheDocument();
      expect(screen.getByRole("radio", { name: /Left/i })).toBeInTheDocument();
      expect(screen.getByRole("radio", { name: /Center/i })).toBeInTheDocument();
      expect(screen.getByRole("radio", { name: /Right/i })).toBeInTheDocument();
    });

    it("shows existing shortcode value from content", () => {
      setup({ ticketTailorShortcode: "[tt-event url='https://example.com']" });
      expect(
        screen.getByDisplayValue("[tt-event url='https://example.com']"),
      ).toBeInTheDocument();
    });

    it("selects the Left alignment radio when content specifies left", () => {
      setup({ ticketTailorAlignment: "left" });
      // base-ui RadioGroupItem uses aria-checked on the span role="radio".
      // "center" is not a valid BlockAlignment so it coerces to "none";
      // use "left" which is explicitly allowed.
      const leftRadio = screen.getByRole("radio", { name: /Left/i });
      expect(leftRadio).toHaveAttribute("aria-checked", "true");
    });
  });

  describe("alignment changes", () => {
    it("calls onContentChange immediately when the Left alignment label is clicked", () => {
      // base-ui's RadioGroup wires onValueChange to the Label click, not the
      // radio span. Click the Label element that wraps the "Left" text.
      const { onContentChange } = setup({ ticketTailorAlignment: "none" });
      // The label has htmlFor="tt-align-left"
      const label = document.querySelector('label[for="tt-align-left"]') as HTMLElement;
      fireEvent.click(label);
      expect(onContentChange).toHaveBeenCalledWith({ ticketTailorAlignment: "left" });
    });

    it("calls onContentChange with center alignment when the Center label is clicked", () => {
      const { onContentChange } = setup();
      const label = document.querySelector('label[for="tt-align-center"]') as HTMLElement;
      fireEvent.click(label);
      expect(onContentChange).toHaveBeenCalledWith({ ticketTailorAlignment: "center" });
    });
  });

  describe("shortcode input — debounced", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("updates the textarea value immediately on input", () => {
      // Use fireEvent (synchronous) so fake timers don't interfere with userEvent's
      // internal async scheduling.
      setup({ ticketTailorShortcode: "" });
      const textarea = screen.getByPlaceholderText(/Paste your TicketTailor shortcode/i);
      fireEvent.change(textarea, { target: { value: "hello" } });
      expect(textarea).toHaveValue("hello");
    });

    it("calls onContentChange with the shortcode after the debounce delay", () => {
      const { onContentChange } = setup({ ticketTailorShortcode: "" });
      const textarea = screen.getByPlaceholderText(/Paste your TicketTailor shortcode/i);
      fireEvent.change(textarea, { target: { value: "abc" } });
      // Before the debounce fires, onContentChange should not yet have been called
      // with the new shortcode.
      expect(onContentChange).not.toHaveBeenCalledWith({ ticketTailorShortcode: "abc" });
      act(() => { vi.advanceTimersByTime(500); });
      expect(onContentChange).toHaveBeenCalledWith({ ticketTailorShortcode: "abc" });
    });
  });
});
