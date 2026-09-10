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
    uploadErrorMessage: (error: unknown, fallback = "Upload failed. Please try again.") =>
      error instanceof UploadError ? error.userMessage : fallback,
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
    it("renders the Upload | URL segmented control", () => {
      render(<ImageUpload onChange={vi.fn()} />);
      expect(screen.getByRole("radio", { name: "Upload" })).toBeInTheDocument();
      expect(screen.getByRole("radio", { name: "URL" })).toBeInTheDocument();
    });

    it("renders with a custom label", () => {
      render(<ImageUpload label="Hero Image" onChange={vi.fn()} />);
      expect(screen.getByText("Hero Image")).toBeInTheDocument();
    });

    it("renders a hidden file input in upload mode", () => {
      render(<ImageUpload onChange={vi.fn()} />);
      const fileInput = document.querySelector('input[type="file"]');
      expect(fileInput).toBeInTheDocument();
    });

    it("shows accepted formats hint", () => {
      render(<ImageUpload onChange={vi.fn()} />);
      expect(screen.getByText(/JPEG, PNG, WebP/i)).toBeInTheDocument();
    });

    it("shows the drop/browse prompt", () => {
      render(<ImageUpload onChange={vi.fn()} />);
      expect(screen.getByText("browse")).toBeInTheDocument();
    });
  });

  describe("URL mode", () => {
    it("shows the URL input after switching to URL mode", async () => {
      const user = userEvent.setup();
      render(<ImageUpload onChange={vi.fn()} />);
      await user.click(screen.getByRole("radio", { name: "URL" }));
      expect(screen.getByPlaceholderText("https://…")).toBeInTheDocument();
    });

    it("calls onChange as the URL input value changes", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<ImageUpload onChange={onChange} />);
      await user.click(screen.getByRole("radio", { name: "URL" }));
      const input = screen.getByPlaceholderText("https://…");
      await user.type(input, "x");
      expect(onChange).toHaveBeenCalledWith("x");
    });
  });

  describe("image preview (value set)", () => {
    it("shows the thumbnail image when value is provided", () => {
      render(
        <ImageUpload
          value="https://example.com/img.jpg"
          onChange={vi.fn()}
        />,
      );
      const img = document.querySelector("img");
      expect(img).toHaveAttribute("src", "https://example.com/img.jpg");
    });

    it("shows the filename and a Replace affordance", () => {
      render(
        <ImageUpload
          value="https://example.com/img.jpg"
          onChange={vi.fn()}
        />,
      );
      expect(screen.getByText("img.jpg")).toBeInTheDocument();
      expect(screen.getByText("Replace")).toBeInTheDocument();
    });

    it("calls onChange with empty string when Remove is clicked", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(
        <ImageUpload
          value="https://example.com/img.jpg"
          onChange={onChange}
        />,
      );
      await user.click(screen.getByRole("button", { name: /Remove/i }));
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
        // The server derives the R2 key prefix from the page id now; the client
        // no longer builds a path string.
        expect(mockUploadImage).toHaveBeenCalledWith(file, "page-42");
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
