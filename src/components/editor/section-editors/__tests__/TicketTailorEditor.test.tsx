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

function renderEditor(content: Record<string, unknown> = {}) {
  const onContentChange = vi.fn();
  const utils = render(
    <TicketTailorEditor sectionId="s1" content={content} onContentChange={onContentChange} />,
  );
  return { onContentChange, ...utils };
}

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
      const leftRadio = screen.getByRole("radio", { name: /Left/i });
      expect(leftRadio).toHaveAttribute("aria-checked", "true");
    });

    it("selects the Center alignment radio when content specifies center", () => {
      // Regression guard (C-2): the read-back guard used to omit "center",
      // desyncing the control even though "center" is a valid saved value.
      setup({ ticketTailorAlignment: "center" });
      const centerRadio = screen.getByRole("radio", { name: /Center/i });
      expect(centerRadio).toHaveAttribute("aria-checked", "true");
    });
  });

  describe("alignment changes", () => {
    it("calls onContentChange immediately when the Left alignment option is clicked", () => {
      // Alignment is a ChromeSegmented (role="radio" options).
      const { onContentChange } = setup({ ticketTailorAlignment: "none" });
      fireEvent.click(screen.getByRole("radio", { name: "Left" }));
      expect(onContentChange).toHaveBeenCalledWith({ ticketTailorAlignment: "left" });
    });

    it("calls onContentChange with center alignment when the Center option is clicked", () => {
      const { onContentChange } = setup();
      fireEvent.click(screen.getByRole("radio", { name: "Center" }));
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

    it("flushes the latest pending edit on unmount instead of dropping it", () => {
      const { onContentChange, unmount } = renderEditor({ ticketTailorShortcode: "" });
      const textarea = screen.getByPlaceholderText(/Paste your TicketTailor shortcode/i);
      fireEvent.change(textarea, { target: { value: "unsaved" } });
      // Unmount before the 500ms debounce fires (e.g. switching sections) — the
      // pending edit must still reach onContentChange exactly once.
      unmount();
      expect(onContentChange).toHaveBeenCalledTimes(1);
      expect(onContentChange).toHaveBeenCalledWith({ ticketTailorShortcode: "unsaved" });
    });

    it("does not double-write when the debounce already fired before unmount", () => {
      const { onContentChange, unmount } = renderEditor({ ticketTailorShortcode: "" });
      const textarea = screen.getByPlaceholderText(/Paste your TicketTailor shortcode/i);
      fireEvent.change(textarea, { target: { value: "saved" } });
      act(() => { vi.advanceTimersByTime(500); });
      expect(onContentChange).toHaveBeenCalledTimes(1);
      unmount();
      expect(onContentChange).toHaveBeenCalledTimes(1);
    });

    it("flushes the pending edit immediately on blur", () => {
      const { onContentChange } = renderEditor({ ticketTailorShortcode: "" });
      const textarea = screen.getByPlaceholderText(/Paste your TicketTailor shortcode/i);
      fireEvent.change(textarea, { target: { value: "blurred" } });
      fireEvent.blur(textarea);
      expect(onContentChange).toHaveBeenCalledTimes(1);
      expect(onContentChange).toHaveBeenCalledWith({ ticketTailorShortcode: "blurred" });
      // The debounce timer was cancelled by the blur flush, so advancing past it
      // must not produce a second write.
      act(() => { vi.advanceTimersByTime(500); });
      expect(onContentChange).toHaveBeenCalledTimes(1);
    });
  });
});
