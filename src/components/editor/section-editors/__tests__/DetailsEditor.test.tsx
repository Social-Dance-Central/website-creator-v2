/**
 * DetailsEditor tests.
 *
 * Pure component — no external deps beyond UI primitives.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DetailsEditor from "../DetailsEditor";

function setup(content: Record<string, unknown> = {}) {
  const onContentChange = vi.fn();
  render(
    <DetailsEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
    />,
  );
  return { onContentChange };
}

describe("DetailsEditor", () => {
  describe("initial render", () => {
    it("renders the Dance Styles section", () => {
      setup();
      expect(screen.getByText("Dance styles")).toBeInTheDocument();
    });

    it("renders the Instructors section", () => {
      setup();
      expect(screen.getByText("Instructors")).toBeInTheDocument();
    });

    it("renders the DJs section", () => {
      setup();
      expect(screen.getByText("DJs")).toBeInTheDocument();
    });

    it("renders the Dress Code input", () => {
      setup();
      expect(
        screen.getByPlaceholderText("e.g., Smart casual"),
      ).toBeInTheDocument();
    });

    it("renders the Custom Details section", () => {
      setup();
      expect(screen.getByText("Custom details")).toBeInTheDocument();
    });

    it("pre-fills dance styles from content", () => {
      setup({ danceStyles: ["Salsa", "Bachata"] });
      expect(screen.getByDisplayValue("Salsa")).toBeInTheDocument();
      expect(screen.getByDisplayValue("Bachata")).toBeInTheDocument();
    });

    it("pre-fills dress code from content", () => {
      setup({ dressCode: "Smart casual" });
      expect(screen.getByDisplayValue("Smart casual")).toBeInTheDocument();
    });
  });

  describe("dance styles list", () => {
    it("adds an empty string when Add Style is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ danceStyles: [] });
      await user.click(screen.getByRole("button", { name: /Add Style/i }));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ danceStyles: [""] }),
      );
    });

    it("calls onContentChange with updated value when a style input changes", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ danceStyles: [""] });
      const input = screen.getByPlaceholderText("e.g., Salsa");
      await user.type(input, "Merengue");
      await waitFor(() => {
        const lastCall = onContentChange.mock.calls.at(-1)?.[0] as {
          danceStyles: string[];
        };
        expect(lastCall.danceStyles[0]).toContain("e"); // last char of "Merengue"
      });
    });

    it("removes a style when the trash button is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ danceStyles: ["Salsa"] });
      const trashBtns = screen.getAllByRole("button").filter((b) =>
        b.classList.contains("text-chrome-danger"),
      );
      await user.click(trashBtns[0]!);
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ danceStyles: [] }),
      );
    });
  });

  describe("instructors list", () => {
    it("adds an empty string when Add Instructor is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ instructors: [] });
      await user.click(screen.getByRole("button", { name: /Add Instructor/i }));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ instructors: [""] }),
      );
    });
  });

  describe("DJs list", () => {
    it("adds an empty string when Add DJ is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ djs: [] });
      await user.click(screen.getByRole("button", { name: /Add DJ/i }));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ djs: [""] }),
      );
    });
  });

  describe("dress code", () => {
    it("calls onContentChange with updated dressCode when input changes", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ dressCode: "" });
      await user.type(
        screen.getByPlaceholderText("e.g., Smart casual"),
        "B",
      );
      await waitFor(() => {
        const lastCall = onContentChange.mock.calls.at(-1)?.[0] as {
          dressCode: string;
        };
        expect(lastCall.dressCode).toBe("B");
      });
    });
  });

  describe("custom details", () => {
    it("adds a new blank custom detail when Add Detail is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ customDetails: [] });
      await user.click(screen.getByRole("button", { name: /Add Detail/i }));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({
          customDetails: [{ id: expect.any(String), title: "", description: "" }],
        }),
      );
    });

    it("renders existing custom detail title and description", () => {
      setup({
        customDetails: [{ title: "Parking", description: "Free on site" }],
      });
      expect(screen.getByDisplayValue("Parking")).toBeInTheDocument();
      expect(screen.getByDisplayValue("Free on site")).toBeInTheDocument();
    });

    it("removes a custom detail when its trash button is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        customDetails: [{ title: "Parking", description: "Free on site" }],
      });
      const trashBtns = screen.getAllByRole("button").filter((b) =>
        b.classList.contains("text-chrome-danger"),
      );
      // Last destructive button belongs to the custom detail row
      await user.click(trashBtns[trashBtns.length - 1]!);
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ customDetails: [] }),
      );
    });
  });
});
