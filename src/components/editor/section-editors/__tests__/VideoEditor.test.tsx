/**
 * VideoEditor tests.
 *
 * Mocks: VideoUpload (heavy upload component with media-upload API calls).
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import VideoEditor from "../VideoEditor";

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("@/components/editor/shared/VideoUpload", () => ({
  VideoUpload: ({ onChange }: { onChange: (url: string) => void }) => (
    <div data-testid="video-upload">
      <button onClick={() => { onChange("https://cdn.example.com/video.mp4"); }}>
        Mock Upload
      </button>
    </div>
  ),
}));

// ── Helpers ────────────────────────────────────────────────────────────────

function setup(content: Record<string, unknown> = {}) {
  const onContentChange = vi.fn();
  render(
    <VideoEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
    />,
  );
  return { onContentChange };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("VideoEditor", () => {
  it("has a description for screen readers and assistants, apart from the caption", async () => {
    const { onContentChange } = setup({ caption: "Our show" });
    await userEvent.type(screen.getByLabelText("Video description"), "A");
    expect(onContentChange).toHaveBeenCalledWith({ videoDescription: "A" });
  });

  describe("rendering", () => {
    it("renders Video Source select", () => {
      setup();
      expect(screen.getByText("Video Source")).toBeInTheDocument();
    });

    it("renders Caption textarea", () => {
      setup();
      expect(screen.getByText("Caption (optional)")).toBeInTheDocument();
    });

    it("renders YouTube URL input by default", () => {
      setup();
      expect(screen.getByText("YouTube URL")).toBeInTheDocument();
    });

    it("shows existing caption value", () => {
      setup({ caption: "My dance video" });
      expect(screen.getByDisplayValue("My dance video")).toBeInTheDocument();
    });

    it("shows YouTube URL placeholder by default", () => {
      setup({ videoType: "youtube" });
      expect(screen.getByPlaceholderText("https://youtube.com/watch?v=...")).toBeInTheDocument();
    });
  });

  describe("video type — youtube (default)", () => {
    it("shows YouTube URL label", () => {
      setup({ videoType: "youtube" });
      expect(screen.getByText("YouTube URL")).toBeInTheDocument();
    });

    it("calls onContentChange with updated videoUrl when typed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ videoType: "youtube", videoUrl: "" });
      await user.type(screen.getByPlaceholderText("https://youtube.com/watch?v=..."), "h");
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ videoUrl: expect.stringContaining("h") }),
      );
    });
  });

  describe("video type — vimeo", () => {
    it("shows Vimeo URL label when videoType is vimeo", () => {
      setup({ videoType: "vimeo" });
      expect(screen.getByText("Vimeo URL")).toBeInTheDocument();
    });

    it("shows Vimeo URL placeholder when videoType is vimeo", () => {
      setup({ videoType: "vimeo" });
      expect(screen.getByPlaceholderText("https://vimeo.com/...")).toBeInTheDocument();
    });

    it("calls onContentChange with updated videoUrl for vimeo", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ videoType: "vimeo", videoUrl: "" });
      await user.type(screen.getByPlaceholderText("https://vimeo.com/..."), "v");
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ videoUrl: expect.stringContaining("v") }),
      );
    });
  });

  describe("video type — upload", () => {
    it("renders VideoUpload component when videoType is upload", () => {
      setup({ videoType: "upload" });
      expect(screen.getByTestId("video-upload")).toBeInTheDocument();
    });

    it("calls onContentChange with videoUrl when upload mock fires", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ videoType: "upload" });
      await user.click(screen.getByRole("button", { name: "Mock Upload" }));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ videoUrl: "https://cdn.example.com/video.mp4" }),
      );
    });
  });

  describe("caption editing", () => {
    it("calls onContentChange with updated caption when typed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ caption: "" });
      await user.type(
        screen.getByPlaceholderText("Text shown under the video..."),
        "C",
      );
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ caption: expect.stringContaining("C") }),
      );
    });
  });
});
