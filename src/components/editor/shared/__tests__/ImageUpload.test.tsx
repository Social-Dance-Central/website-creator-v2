/**
 * ImageUpload tests.
 *
 * Mocks @/lib/media-upload so no real fetch is triggered.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ImageUpload } from "../ImageUpload";

// ── Mocks ──────────────────────────────────────────────────────────────────

const mockUploadImage = vi.fn();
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
    uploadImage: (...args: unknown[]) => mockUploadImage(...args),
    uploadVideo: vi.fn(),
    enqueueImageVariants: vi.fn().mockResolvedValue(undefined),
    UploadError,
  };
});

// The component imports UploadError from the (mocked) module, so this is the
// same class instances are checked against via `instanceof`.
import { UploadError } from "@/lib/media-upload";

// ── Tests ──────────────────────────────────────────────────────────────────

describe("ImageUpload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("empty state (no value)", () => {
    it("renders the Upload tab by default", () => {
      render(<ImageUpload onChange={vi.fn()} />);
      expect(screen.getByRole("tab", { name: /Upload/i })).toBeInTheDocument();
    });

    it("renders the URL tab", () => {
      render(<ImageUpload onChange={vi.fn()} />);
      expect(screen.getByRole("tab", { name: /URL/i })).toBeInTheDocument();
    });

    it("renders with a custom label", () => {
      render(<ImageUpload label="Hero Image" onChange={vi.fn()} />);
      expect(screen.getByText("Hero Image")).toBeInTheDocument();
    });

    it("renders a file input in the upload tab", () => {
      render(<ImageUpload onChange={vi.fn()} />);
      const fileInput = document.querySelector('input[type="file"]');
      expect(fileInput).toBeInTheDocument();
    });

    it("shows accepted formats hint", () => {
      render(<ImageUpload onChange={vi.fn()} />);
      expect(screen.getByText(/JPEG, PNG, WebP/i)).toBeInTheDocument();
    });
  });

  describe("URL tab", () => {
    it("shows the URL input after switching to URL tab", async () => {
      const user = userEvent.setup();
      render(<ImageUpload onChange={vi.fn()} />);
      await user.click(screen.getByRole("tab", { name: /URL/i }));
      expect(
        screen.getByPlaceholderText("https://example.com/image.jpg"),
      ).toBeInTheDocument();
    });

    it("calls onChange with the URL when link button is clicked", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<ImageUpload onChange={onChange} />);
      await user.click(screen.getByRole("tab", { name: /URL/i }));
      await user.type(
        screen.getByPlaceholderText("https://example.com/image.jpg"),
        "https://example.com/photo.jpg",
      );
      await user.click(screen.getByRole("button", { name: "" })); // LinkIcon button
      expect(onChange).toHaveBeenCalledWith("https://example.com/photo.jpg");
    });

    it("calls onChange when Enter is pressed in the URL input", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<ImageUpload onChange={onChange} />);
      await user.click(screen.getByRole("tab", { name: /URL/i }));
      const input = screen.getByPlaceholderText(
        "https://example.com/image.jpg",
      );
      await user.type(input, "https://example.com/pic.jpg{Enter}");
      expect(onChange).toHaveBeenCalledWith("https://example.com/pic.jpg");
    });

    it("does not call onChange when URL input is empty and Enter pressed", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<ImageUpload onChange={onChange} />);
      await user.click(screen.getByRole("tab", { name: /URL/i }));
      const input = screen.getByPlaceholderText(
        "https://example.com/image.jpg",
      );
      await user.type(input, "{Enter}");
      expect(onChange).not.toHaveBeenCalled();
    });
  });

  describe("image preview (value set)", () => {
    it("shows an img element when value is provided", () => {
      render(
        <ImageUpload
          value="https://example.com/img.jpg"
          onChange={vi.fn()}
        />,
      );
      const img = screen.getByRole("img", { name: /Preview/i });
      expect(img).toHaveAttribute("src", "https://example.com/img.jpg");
    });

    it("hides the tab panel when value is set", () => {
      render(
        <ImageUpload
          value="https://example.com/img.jpg"
          onChange={vi.fn()}
        />,
      );
      expect(screen.queryByRole("tab", { name: /Upload/i })).not.toBeInTheDocument();
    });

    it("calls onChange with empty string when remove button is clicked", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(
        <ImageUpload
          value="https://example.com/img.jpg"
          onChange={onChange}
        />,
      );
      await user.click(screen.getByRole("button", { name: "" }));
      expect(onChange).toHaveBeenCalledWith("");
    });
  });

  describe("file upload", () => {
    it("calls uploadImage and then onChange with the resulting URL", async () => {
      mockUploadImage.mockResolvedValue({ url: "https://cdn.example.com/uploaded.jpg" });
      const onChange = vi.fn();
      render(<ImageUpload onChange={onChange} pageId="page-42" />);

      const fileInput = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      const file = new File(["img"], "photo.jpg", { type: "image/jpeg" });

      await userEvent.upload(fileInput, file);

      await waitFor(() => {
        expect(mockUploadImage).toHaveBeenCalledWith(file, "pages/page-42");
        expect(onChange).toHaveBeenCalledWith(
          "https://cdn.example.com/uploaded.jpg",
        );
      });
    });

    it("surfaces the friendly userMessage (not the technical one) when upload fails", async () => {
      mockUploadImage.mockRejectedValue(
        new UploadError(
          "Upload failed (HTTP 403). Please try again.",
          "We couldn't upload your image. Please try again.",
        ),
      );
      const onChange = vi.fn();
      render(<ImageUpload onChange={onChange} pageId="page-42" />);

      const fileInput = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      const file = new File(["img"], "photo.jpg", { type: "image/jpeg" });

      await userEvent.upload(fileInput, file);

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(
        "We couldn't upload your image. Please try again.",
      );
      // The technical detail must not leak into the UI.
      expect(alert).not.toHaveTextContent("HTTP 403");
      expect(onChange).not.toHaveBeenCalled();
    });

    it("shows a generic friendly message for an unexpected (non-UploadError) failure", async () => {
      mockUploadImage.mockRejectedValue(new TypeError("Failed to fetch"));
      const onChange = vi.fn();
      render(<ImageUpload onChange={onChange} pageId="page-42" />);

      const fileInput = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      const file = new File(["img"], "photo.jpg", { type: "image/jpeg" });

      await userEvent.upload(fileInput, file);

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(
        "We couldn't upload your image. Please try again.",
      );
      expect(alert).not.toHaveTextContent("Failed to fetch");
      expect(onChange).not.toHaveBeenCalled();
    });
  });
});
