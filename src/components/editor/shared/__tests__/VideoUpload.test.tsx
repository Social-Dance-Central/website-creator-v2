/**
 * VideoUpload tests.
 *
 * Mocks @/lib/media-upload so no real fetch is triggered.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { VideoUpload } from "../VideoUpload";

// ── Mocks ──────────────────────────────────────────────────────────────────

const mockUploadVideo = vi.fn();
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
    uploadImage: vi.fn(),
    uploadVideo: (...args: unknown[]) => mockUploadVideo(...args),
    UploadError,
    uploadErrorMessage: (error: unknown, fallback = "Upload failed. Please try again.") =>
      error instanceof UploadError ? error.userMessage : fallback,
  };
});

import { UploadError } from "@/lib/media-upload";

// ── Tests ──────────────────────────────────────────────────────────────────

describe("VideoUpload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("empty state (no value)", () => {
    it("renders the Upload | URL segmented control", () => {
      render(<VideoUpload onChange={vi.fn()} />);
      expect(screen.getByRole("radio", { name: "Upload" })).toBeInTheDocument();
      expect(screen.getByRole("radio", { name: "URL" })).toBeInTheDocument();
    });

    it("renders with the default 'Video' label", () => {
      render(<VideoUpload onChange={vi.fn()} />);
      expect(screen.getByText("Video")).toBeInTheDocument();
    });

    it("renders with a custom label", () => {
      render(<VideoUpload label="Background Video" onChange={vi.fn()} />);
      expect(screen.getByText("Background Video")).toBeInTheDocument();
    });

    it("renders a hidden file input accepting mp4 and webm", () => {
      render(<VideoUpload onChange={vi.fn()} />);
      const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]');
      expect(fileInput).toBeInTheDocument();
      expect(fileInput?.accept).toContain("video/mp4");
    });

    it("shows the max size hint", () => {
      render(<VideoUpload onChange={vi.fn()} />);
      expect(screen.getByText(/MP4, WebM/i)).toBeInTheDocument();
    });

    it("shows the drop/browse prompt", () => {
      render(<VideoUpload onChange={vi.fn()} />);
      expect(screen.getByText("browse")).toBeInTheDocument();
    });
  });

  describe("URL mode", () => {
    it("shows URL input after switching to URL mode", async () => {
      const user = userEvent.setup();
      render(<VideoUpload onChange={vi.fn()} />);
      await user.click(screen.getByRole("radio", { name: "URL" }));
      expect(screen.getByPlaceholderText("https://…")).toBeInTheDocument();
    });

    it("calls onChange as the URL input value changes", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<VideoUpload onChange={onChange} />);
      await user.click(screen.getByRole("radio", { name: "URL" }));
      const input = screen.getByPlaceholderText("https://…");
      await user.type(input, "x");
      expect(onChange).toHaveBeenCalledWith("x");
    });
  });

  describe("video set (value provided)", () => {
    it("shows the filename and a Replace affordance", () => {
      render(
        <VideoUpload
          value="https://cdn.example.com/clip.mp4"
          onChange={vi.fn()}
        />,
      );
      expect(screen.getByText("clip.mp4")).toBeInTheDocument();
      expect(screen.getByText("Replace")).toBeInTheDocument();
    });

    it("calls onChange with empty string when Remove is clicked", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(
        <VideoUpload
          value="https://cdn.example.com/clip.mp4"
          onChange={onChange}
        />,
      );
      await user.click(screen.getByRole("button", { name: /Remove/i }));
      expect(onChange).toHaveBeenCalledWith("");
    });
  });

  describe("file upload", () => {
    it("calls uploadVideo and then onChange with the resulting URL", async () => {
      mockUploadVideo.mockResolvedValue({ url: "https://cdn.example.com/uploaded.mp4" });
      const onChange = vi.fn();
      render(<VideoUpload onChange={onChange} pageId="page-99" />);

      const fileInput = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      const file = new File(["video"], "clip.mp4", { type: "video/mp4" });

      await userEvent.upload(fileInput, file);

      await waitFor(() => {
        // The server derives the R2 key prefix from the page id now; the client
        // no longer builds a path string.
        expect(mockUploadVideo).toHaveBeenCalledWith(file, "page-99");
        expect(onChange).toHaveBeenCalledWith(
          "https://cdn.example.com/uploaded.mp4",
        );
      });
    });

    it("surfaces the friendly userMessage (not the technical one) and does not call onChange on failure", async () => {
      mockUploadVideo.mockRejectedValue(
        new UploadError(
          "Upload failed (HTTP 403). Please try again.",
          "We couldn't upload your video. Please try again.",
        ),
      );
      const onChange = vi.fn();
      render(<VideoUpload onChange={onChange} pageId="page-99" />);

      const fileInput = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      const file = new File(["video"], "clip.mp4", { type: "video/mp4" });

      await userEvent.upload(fileInput, file);

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("We couldn't upload your video. Please try again.");
      expect(alert).not.toHaveTextContent("HTTP 403");
      expect(onChange).not.toHaveBeenCalled();
    });
  });
});
