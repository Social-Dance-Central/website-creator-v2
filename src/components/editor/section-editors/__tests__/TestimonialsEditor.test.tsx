/**
 * TestimonialsEditor tests.
 *
 * Mocks: RichTextEditor, ImageUpload (heavy sub-components).
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import TestimonialsEditor from "../TestimonialsEditor";

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("@/components/editor/shared/RichTextEditor", () => ({
  RichTextEditor: () => <div data-testid="rich-text-editor" />,
}));

vi.mock("@/components/editor/shared/ImageUpload", () => ({
  ImageUpload: () => <div data-testid="image-upload" />,
}));

// ── Helpers ────────────────────────────────────────────────────────────────

function setup(content: Record<string, unknown> = {}) {
  const onContentChange = vi.fn();
  render(
    <TestimonialsEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
    />,
  );
  return { onContentChange };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("TestimonialsEditor", () => {
  describe("empty state", () => {
    it("renders the Add Testimonial button when no testimonials exist", () => {
      setup();
      expect(
        screen.getByRole("button", { name: /Add Testimonial/i }),
      ).toBeInTheDocument();
    });

    it("does not render any testimonial card when testimonials array is empty", () => {
      setup({ testimonials: [] });
      expect(screen.queryByText(/Testimonial 1/i)).not.toBeInTheDocument();
    });
  });

  describe("rendering existing testimonials", () => {
    it("renders a card for each testimonial", () => {
      setup({
        testimonials: [
          { quote: "Great!", authorName: "Alice" },
          { quote: "Loved it!", authorName: "Bob" },
        ],
      });
      expect(screen.getByText("Testimonial 1")).toBeInTheDocument();
      expect(screen.getByText("Testimonial 2")).toBeInTheDocument();
    });

    it("shows author name input for each testimonial", () => {
      setup({
        testimonials: [{ quote: "", authorName: "Alice" }],
      });
      expect(screen.getByDisplayValue("Alice")).toBeInTheDocument();
    });

    it("renders star buttons for rating", () => {
      setup({
        testimonials: [{ quote: "", authorName: "Alice", rating: undefined }],
      });
      // 5 star buttons
      const starButtons = screen.getAllByRole("button").filter(
        (b) => !b.textContent?.includes("Testimonial") && !b.textContent?.includes("Add"),
      );
      expect(starButtons.length).toBeGreaterThanOrEqual(5);
    });
  });

  describe("adding a testimonial", () => {
    it("calls onContentChange with a new empty testimonial when Add Testimonial is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ testimonials: [] });
      await user.click(screen.getByRole("button", { name: /Add Testimonial/i }));
      expect(onContentChange).toHaveBeenCalledWith({
        testimonials: [{ quote: "", authorName: "" }],
      });
    });

    it("appends to existing testimonials when Add Testimonial is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        testimonials: [{ quote: "Q", authorName: "Alice" }],
      });
      await user.click(screen.getByRole("button", { name: /Add Testimonial/i }));
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as {
        testimonials: unknown[];
      };
      expect(lastCall.testimonials).toHaveLength(2);
    });
  });

  describe("removing a testimonial", () => {
    it("calls onContentChange with the testimonial removed when trash button is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        testimonials: [{ quote: "A", authorName: "Alice" }],
      });
      // The remove button is variant ghost with destructive text colour
      const removeBtn = screen.getAllByRole("button").find(
        (b) => b.querySelector("svg") && !b.textContent?.includes("Testimonial") && !b.textContent?.includes("Add"),
      );
      await user.click(removeBtn!);
      expect(onContentChange).toHaveBeenCalledWith({ testimonials: [] });
    });
  });

  describe("updating testimonial fields", () => {
    it("calls onContentChange with updated authorName when input is changed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        testimonials: [{ quote: "", authorName: "" }],
      });
      const nameInput = screen.getByPlaceholderText("John Doe");
      await user.type(nameInput, "Z");
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as {
        testimonials: Array<{ authorName: string }>;
      };
      expect(lastCall.testimonials[0]?.authorName).toContain("Z");
    });

    it("calls onContentChange with updated authorTitle when Title/Role input is changed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        testimonials: [{ quote: "", authorName: "Alice", authorTitle: "" }],
      });
      const titleInput = screen.getByPlaceholderText("Dance Instructor");
      await user.type(titleInput, "Z");
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as {
        testimonials: Array<{ authorTitle: string }>;
      };
      expect(lastCall.testimonials[0]?.authorTitle).toContain("Z");
    });
  });

  describe("star rating", () => {
    it("calls onContentChange with the clicked star rating", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        testimonials: [{ quote: "", authorName: "Alice", rating: undefined }],
      });
      // The five star buttons come before the Add Testimonial button
      const allButtons = screen.getAllByRole("button");
      const starButtons = allButtons.filter((b) =>
        b.className.includes("transition-transform"),
      );
      // Click star 3
      await user.click(starButtons[2]!);
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as {
        testimonials: Array<{ rating: number }>;
      };
      expect(lastCall.testimonials[0]?.rating).toBe(3);
    });

    it("removes the rating when the same star is clicked again", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        testimonials: [{ quote: "", authorName: "Alice", rating: 3 }],
      });
      const allButtons = screen.getAllByRole("button");
      const starButtons = allButtons.filter((b) =>
        b.className.includes("transition-transform"),
      );
      // Click star 3 again to deselect
      await user.click(starButtons[2]!);
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as {
        testimonials: Array<{ rating: undefined }>;
      };
      expect(lastCall.testimonials[0]?.rating).toBeUndefined();
    });
  });
});
