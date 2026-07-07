/**
 * LocationEditor tests.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LocationEditor from "../LocationEditor";

// ── Helpers ────────────────────────────────────────────────────────────────

function setup(content: Record<string, unknown> = {}) {
  const onContentChange = vi.fn();
  render(
    <LocationEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
    />,
  );
  return { onContentChange };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("LocationEditor", () => {
  describe("rendering", () => {
    it("renders Venue Name input", () => {
      setup();
      expect(screen.getByLabelText("Venue Name")).toBeInTheDocument();
    });

    it("renders Address input", () => {
      setup();
      expect(screen.getByLabelText("Address")).toBeInTheDocument();
    });

    it("renders City input", () => {
      setup();
      expect(screen.getByLabelText("City")).toBeInTheDocument();
    });

    it("renders Country input", () => {
      setup();
      expect(screen.getByLabelText("Country")).toBeInTheDocument();
    });

    it("shows existing venueName value", () => {
      setup({ venueName: "Studio XYZ" });
      expect(screen.getByDisplayValue("Studio XYZ")).toBeInTheDocument();
    });

    it("shows existing address value", () => {
      setup({ address: "123 Main St" });
      expect(screen.getByDisplayValue("123 Main St")).toBeInTheDocument();
    });
  });

  describe("venue name editing", () => {
    it("calls onContentChange with updated venueName when typed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ venueName: "" });
      await user.type(screen.getByPlaceholderText("e.g., Dance Studio XYZ"), "V");
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ venueName: expect.stringContaining("V") }),
      );
    });
  });

  describe("address editing", () => {
    it("calls onContentChange with updated address when typed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ address: "" });
      await user.type(screen.getByPlaceholderText("123 Main Street"), "A");
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ address: expect.stringContaining("A") }),
      );
    });
  });

  describe("city editing", () => {
    it("calls onContentChange with updated city when typed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ city: "" });
      await user.type(screen.getByPlaceholderText("City"), "C");
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ city: expect.stringContaining("C") }),
      );
    });
  });

  describe("country editing", () => {
    it("calls onContentChange with updated country when typed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ country: "" });
      await user.type(screen.getByPlaceholderText("Country"), "F");
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ country: expect.stringContaining("F") }),
      );
    });
  });
});
