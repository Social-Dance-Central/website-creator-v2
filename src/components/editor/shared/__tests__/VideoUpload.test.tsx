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
    it("renders the Upload and URL tabs", () => {
      render(<VideoUpload onChange={vi.fn()} />);
      expect(screen.getByRole("tab", { name: /Upload/i })).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: /URL/i })).toBeInTheDocument();
    });

    it("renders with the default 'Video' label", () => {
      render(<VideoUpload onChange={vi.fn()} />);
      expect(screen.getByText("Video")).toBeInTheDocument();
    });

    it("renders with a custom label", () => {
      render(<VideoUpload label="Background Video" onChange={vi.fn()} />);
      expect(screen.getByText("Background Video")).toBeInTheDocument();
    });

    it("renders a file input accepting mp4 and webm", () => {
      render(<VideoUpload onChange={vi.fn()} />);
      const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]');
      expect(fileInput).toBeInTheDocument();
      expect(fileInput?.accept).toContain("video/mp4");
    });

    it("shows the max size hint", () => {
      render(<VideoUpload onChange={vi.fn()} />);
      expect(screen.getByText(/MP4, WebM/i)).toBeInTheDocument();
    });
  });

  describe("URL tab", () => {
    it("shows URL input after switching to URL tab", async () => {
      const user = userEvent.setup();
      render(<VideoUpload onChange={vi.fn()} />);
      await user.click(screen.getByRole("tab", { name: /URL/i }));
      expect(
        screen.getByPlaceholderText("https://example.com/video.mp4"),
      ).toBeInTheDocument();
    });

    it("calls onChange with URL when link button is clicked", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<VideoUpload onChange={onChange} />);
      await user.click(screen.getByRole("tab", { name: /URL/i }));
      await user.type(
        screen.getByPlaceholderText("https://example.com/video.mp4"),
        "https://cdn.example.com/my-video.mp4",
      );
      await user.click(screen.getByRole("button", { name: "" })); // LinkIcon button
      expect(onChange).toHaveBeenCalledWith("https://cdn.example.com/my-video.mp4");
    });

    it("calls onChange when Enter is pressed in URL input", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<VideoUpload onChange={onChange} />);
      await user.click(screen.getByRole("tab", { name: /URL/i }));
      await user.type(
        screen.getByPlaceholderText("https://example.com/video.mp4"),
        "https://cdn.example.com/vid.mp4{Enter}",
      );
      expect(onChange).toHaveBeenCalledWith("https://cdn.example.com/vid.mp4");
    });

    it("does not call onChange when URL is empty", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<VideoUpload onChange={onChange} />);
      await user.click(screen.getByRole("tab", { name: /URL/i }));
      await user.type(
        screen.getByPlaceholderText("https://example.com/video.mp4"),
        "{Enter}",
      );
      expect(onChange).not.toHaveBeenCalled();
    });
  });

  describe("video preview (value set)", () => {
    it("renders a video element when value is provided", () => {
      render(
        <VideoUpload
          value="https://cdn.example.com/clip.mp4"
          onChange={vi.fn()}
        />,
      );
      const video = document.querySelector("video");
      expect(video).toBeInTheDocument();
      expect(video?.getAttribute("src")).toBe("https://cdn.example.com/clip.mp4");
    });

    it("hides the tab panel when a value is set", () => {
      render(
        <VideoUpload
          value="https://cdn.example.com/clip.mp4"
          onChange={vi.fn()}
        />,
      );
      expect(screen.queryByRole("tab", { name: /Upload/i })).not.toBeInTheDocument();
    });

    it("calls onChange with empty string when remove button is clicked", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(
        <VideoUpload
          value="https://cdn.example.com/clip.mp4"
          onChange={onChange}
        />,
      );
      await user.click(screen.getByRole("button", { name: "" }));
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
        expect(mockUploadVideo).toHaveBeenCalledWith(file, "pages/page-99");
        expect(onChange).toHaveBeenCalledWith("https://cdn.example.com/uploaded.mp4");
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
