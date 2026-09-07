import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DownloadsEditor from "../DownloadsEditor";

// uploadFile makes a real network call — mock it.
const mockUploadFile = vi.fn().mockResolvedValue({ url: "https://cdn.example.com/file.pdf" });
vi.mock("@/lib/media-upload", () => {
  class UploadError extends Error {
    userMessage: string;
    constructor(technicalMessage: string, userMessage: string) {
      super(technicalMessage);
      this.name = "UploadError";
      this.userMessage = userMessage;
    }
  }
  return {
    uploadFile: (...args: unknown[]) => mockUploadFile(...args),
    UploadError,
    uploadErrorMessage: (error: unknown, fallback = "Upload failed. Please try again.") =>
      error instanceof UploadError ? error.userMessage : fallback,
  };
});

import { UploadError } from "@/lib/media-upload";

function setup(content: Record<string, unknown> = {}) {
  const onContentChange = vi.fn();
  render(
    <DownloadsEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
    />,
  );
  return { onContentChange };
}

const SAMPLE_FILE = {
  name: "My Guide",
  url: "https://example.com/guide.pdf",
  fileName: "guide.pdf",
  fileSize: 102400,
  fileType: "application/pdf",
  description: "A helpful guide",
};

describe("DownloadsEditor", () => {
  describe("rendering", () => {
    it("shows the Downloadable Files label", () => {
      setup();
      expect(screen.getByText("Downloadable Files")).toBeInTheDocument();
    });

    it("shows Upload File and Add by URL tabs", () => {
      setup();
      expect(screen.getByRole("tab", { name: /Upload File/i })).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: /Add by URL/i })).toBeInTheDocument();
    });

    it("renders existing files with their file names", () => {
      setup({ files: [SAMPLE_FILE] });
      expect(screen.getByText("guide.pdf")).toBeInTheDocument();
    });

    it("shows file size for files with a known size", () => {
      setup({ files: [SAMPLE_FILE] });
      // 102400 bytes = 100.0 KB
      expect(screen.getByText("100.0 KB")).toBeInTheDocument();
    });

    it("does not show file size when fileSize is 0", () => {
      setup({
        files: [{ ...SAMPLE_FILE, fileSize: 0 }],
      });
      expect(screen.queryByText(/KB/)).not.toBeInTheDocument();
    });

    it("renders description textarea for existing files", () => {
      setup({ files: [SAMPLE_FILE] });
      expect(screen.getByDisplayValue("A helpful guide")).toBeInTheDocument();
    });
  });

  describe("add by URL", () => {
    it("adds a file via URL when Enter is pressed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ files: [] });
      await user.click(screen.getByRole("tab", { name: /Add by URL/i }));
      const urlInput = screen.getByPlaceholderText("https://example.com/file.pdf");
      await user.type(urlInput, "https://docs.example.com/manual.pdf{Enter}");
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({
          files: expect.arrayContaining([
            expect.objectContaining({ url: "https://docs.example.com/manual.pdf" }),
          ]),
        }),
      );
    });

    it("does not add a file when URL is empty", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ files: [] });
      await user.click(screen.getByRole("tab", { name: /Add by URL/i }));
      await user.keyboard("{Enter}");
      expect(onContentChange).not.toHaveBeenCalled();
    });

    it("uses the optional name when provided", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ files: [] });
      await user.click(screen.getByRole("tab", { name: /Add by URL/i }));
      const nameInput = screen.getByPlaceholderText("File name (optional)");
      const urlInput = screen.getByPlaceholderText("https://example.com/file.pdf");
      await user.type(nameInput, "My Report");
      await user.type(urlInput, "https://example.com/report.pdf{Enter}");
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { files: { name: string }[] };
      expect(lastCall.files[0]!.name).toBe("My Report");
    });

    it("falls back to filename from URL when no name is given", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ files: [] });
      await user.click(screen.getByRole("tab", { name: /Add by URL/i }));
      const urlInput = screen.getByPlaceholderText("https://example.com/file.pdf");
      await user.type(urlInput, "https://example.com/brochure.pdf{Enter}");
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { files: { name: string }[] };
      expect(lastCall.files[0]!.name).toBe("brochure.pdf");
    });
  });

  describe("file removal", () => {
    it("removes a file when its X button is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ files: [SAMPLE_FILE] });
      // The X icon button in the file card has class h-8 w-8
      const removeButton = screen.getAllByRole("button").find(
        (b) => b.className.includes("h-8 w-8"),
      );
      await user.click(removeButton!);
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ files: [] }),
      );
    });
  });

  describe("file editing", () => {
    it("calls onContentChange when display name is typed into", async () => {
      const user = userEvent.setup();
      // Use an empty name so type gives the full value typed
      const { onContentChange } = setup({
        files: [{ ...SAMPLE_FILE, name: "" }],
      });
      const displayNameInput = screen.getByPlaceholderText("Display name");
      await user.type(displayNameInput, "Updated Guide");
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { files: { name: string }[] };
      expect(lastCall.files[0]!.name).toContain("e"); // last char of "Updated Guide"
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({
          files: expect.arrayContaining([expect.objectContaining({ name: expect.stringContaining("U") })]),
        }),
      );
    });

    it("calls onContentChange when description is typed into", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        files: [{ ...SAMPLE_FILE, description: "" }],
      });
      const descriptionInput = screen.getByPlaceholderText("Optional description...");
      await user.type(descriptionInput, "New description");
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { files: { description: string }[] };
      expect(lastCall.files[0]!.description).toContain("n"); // last char of "New description"
    });
  });

  describe("file upload failure", () => {
    it("surfaces the friendly userMessage and does not add a file", async () => {
      mockUploadFile.mockRejectedValueOnce(
        new UploadError(
          "File too large: 60MB (max 50MB)",
          "That file is too large (max 50MB). Please choose a smaller file.",
        ),
      );
      const { onContentChange } = setup({ files: [] });
      const fileInput = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      await userEvent.upload(
        fileInput,
        new File(["x"], "big.pdf", { type: "application/pdf" }),
      );

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(
        "That file is too large (max 50MB). Please choose a smaller file.",
      );
      expect(onContentChange).not.toHaveBeenCalled();
    });
  });
});
