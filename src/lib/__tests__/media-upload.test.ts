import { describe, it, expect, vi, beforeEach } from "vitest";
import { isAllowedImageType, isAllowedFileType } from "@/lib/media-upload";

// ---------------------------------------------------------------------------
// Pure type-guard helpers (no network, no supabase)
// ---------------------------------------------------------------------------

describe("isAllowedImageType", () => {
  it("accepts jpeg", () => {
    expect(isAllowedImageType("image/jpeg")).toBe(true);
  });

  it("accepts png", () => {
    expect(isAllowedImageType("image/png")).toBe(true);
  });

  it("accepts webp", () => {
    expect(isAllowedImageType("image/webp")).toBe(true);
  });

  it("rejects text/html", () => {
    expect(isAllowedImageType("text/html")).toBe(false);
  });

  it("rejects application/pdf", () => {
    expect(isAllowedImageType("application/pdf")).toBe(false);
  });

  it("accepts image/gif", () => {
    expect(isAllowedImageType("image/gif")).toBe(true);
  });

  it("accepts image/svg+xml", () => {
    expect(isAllowedImageType("image/svg+xml")).toBe(true);
  });

  it("rejects video/mp4", () => {
    expect(isAllowedImageType("video/mp4")).toBe(false);
  });
});

describe("isAllowedFileType", () => {
  it("accepts pdf", () => {
    expect(isAllowedFileType("application/pdf")).toBe(true);
  });

  it("accepts zip", () => {
    expect(isAllowedFileType("application/zip")).toBe(true);
  });

  it("accepts image types", () => {
    expect(isAllowedFileType("image/jpeg")).toBe(true);
    expect(isAllowedFileType("image/png")).toBe(true);
  });

  it("rejects text/html", () => {
    expect(isAllowedFileType("text/html")).toBe(false);
  });

  it("accepts video/mp4", () => {
    expect(isAllowedFileType("video/mp4")).toBe(true);
  });

  it("accepts video/webm", () => {
    expect(isAllowedFileType("video/webm")).toBe(true);
  });

  it("accepts audio/mpeg", () => {
    expect(isAllowedFileType("audio/mpeg")).toBe(true);
  });

  it("accepts audio/wav", () => {
    expect(isAllowedFileType("audio/wav")).toBe(true);
  });

  it("accepts text/plain", () => {
    expect(isAllowedFileType("text/plain")).toBe(true);
  });

  it("accepts text/csv", () => {
    expect(isAllowedFileType("text/csv")).toBe(true);
  });

  it("accepts application/x-zip-compressed", () => {
    expect(isAllowedFileType("application/x-zip-compressed")).toBe(true);
  });

  it("accepts Word documents", () => {
    expect(isAllowedFileType("application/msword")).toBe(true);
    expect(
      isAllowedFileType(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ),
    ).toBe(true);
  });

  it("rejects application/javascript", () => {
    expect(isAllowedFileType("application/javascript")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Upload functions — mock supabase client and fetch
// ---------------------------------------------------------------------------

// Uploads go browser → R2 only (no Supabase Storage fallback). We only need
// the auth session for the bearer token.
const getSession = vi.fn();

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => ({
    auth: { getSession },
  }),
}));

// Global fetch stub
const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

beforeEach(() => {
  vi.clearAllMocks();
});

import {
  uploadImage,
  uploadVideo,
  uploadFile,
  enqueueImageVariants,
  UploadError,
  uploadErrorMessage,
} from "@/lib/media-upload";
import {
  MAX_IMAGE_UPLOAD_SIZE,
  MAX_VIDEO_UPLOAD_SIZE,
  MAX_FILE_UPLOAD_SIZE,
} from "@/constants/limits";

// Helpers
/** Uploads are addressed by page now; the server derives the R2 key prefix. */
const PAGE_ID = "11111111-1111-4111-8111-111111111111";

function makeFile(name: string, type: string, size = 1024): File {
  const content = new Uint8Array(size);
  return new File([content], name, { type });
}

function mockNoToken() {
  getSession.mockResolvedValue({ data: { session: null } });
}

function mockToken(token = "tok") {
  getSession.mockResolvedValue({ data: { session: { access_token: token } } });
}

function mockUploadUrlResponse(body: object, ok = true) {
  fetchMock.mockResolvedValueOnce({
    ok,
    json: () => Promise.resolve(body),
  });
}

function mockR2Put(ok = true, status = 200) {
  fetchMock.mockResolvedValueOnce({ ok, status });
}

// ---------------------------------------------------------------------------
// uploadImage
// ---------------------------------------------------------------------------

describe("uploadImage", () => {
  it("throws for unsupported image types", async () => {
    const file = makeFile("doc.pdf", "application/pdf");
    await expect(uploadImage(file, PAGE_ID)).rejects.toThrow(/Unsupported image type/);
  });

  it("throws when the file exceeds MAX_IMAGE_UPLOAD_SIZE", async () => {
    const file = makeFile("big.jpg", "image/jpeg", MAX_IMAGE_UPLOAD_SIZE + 1);
    await expect(uploadImage(file, PAGE_ID)).rejects.toThrow(/File too large/);
  });

  it("uploads to R2 when a presigned URL is available", async () => {
    mockToken();
    mockUploadUrlResponse({
      configured: true,
      uploadUrl: "https://r2.example.com/put",
      publicUrl: "https://cdn.example.com/file.jpg",
    });
    mockR2Put(true);

    const file = makeFile("photo.jpg", "image/jpeg");
    const result = await uploadImage(file, PAGE_ID);

    expect(result.url).toBe("https://cdn.example.com/file.jpg");
    expect(result.filename).toBe("photo.jpg");
  });

  it("throws when no auth token exists", async () => {
    mockNoToken();

    const file = makeFile("photo.png", "image/png");
    await expect(uploadImage(file, PAGE_ID)).rejects.toThrow(/signed in/);
  });

  it("throws when the upload-url endpoint returns a non-ok response", async () => {
    mockToken();
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500 });

    const file = makeFile("photo.gif", "image/gif");
    await expect(uploadImage(file, PAGE_ID)).rejects.toThrow(/Could not start upload/);
  });

  it("throws a friendly message when rate limited (429)", async () => {
    mockToken();
    fetchMock.mockResolvedValueOnce({ ok: false, status: 429 });

    const file = makeFile("photo.jpg", "image/jpeg");
    await expect(uploadImage(file, PAGE_ID)).rejects.toThrow(/Too many uploads/);
  });

  it("throws when configured=false in the upload-url response", async () => {
    mockToken();
    mockUploadUrlResponse({ configured: false });

    const file = makeFile("photo.webp", "image/webp");
    await expect(uploadImage(file, PAGE_ID)).rejects.toThrow(/not configured/);
  });

  it("throws when the R2 PUT request fails", async () => {
    mockToken();
    mockUploadUrlResponse({
      configured: true,
      uploadUrl: "https://r2.example.com/put",
      publicUrl: "https://cdn.example.com/file.jpg",
    });
    mockR2Put(false, 403);

    const file = makeFile("photo.svg", "image/svg+xml");
    await expect(uploadImage(file, PAGE_ID)).rejects.toThrow(/Upload failed \(HTTP 403\)/);
  });

  it("sanitizes special characters in the filename", async () => {
    mockToken();
    mockUploadUrlResponse({
      configured: true,
      uploadUrl: "https://r2.example.com/put",
      publicUrl: "https://cdn.example.com/file.jpg",
    });
    mockR2Put(true);

    // "my photo (1).jpg" → spaces and parentheses each become "_", consecutive
    // underscores are collapsed to one → "my_photo_1_.jpg"
    const file = makeFile("my photo (1).jpg", "image/jpeg");
    const result = await uploadImage(file, PAGE_ID);

    expect(result.filename).toBe("my_photo_1_.jpg");
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { filename: string };
    expect(body.filename).toBe("my_photo_1_.jpg");
  });
});

// ---------------------------------------------------------------------------
// uploadVideo
// ---------------------------------------------------------------------------

describe("uploadVideo", () => {
  it("throws for unsupported video types", async () => {
    const file = makeFile("clip.avi", "video/avi");
    await expect(uploadVideo(file, PAGE_ID)).rejects.toThrow(/Unsupported video type/);
  });

  it("throws when the file exceeds MAX_VIDEO_UPLOAD_SIZE", async () => {
    const file = makeFile("big.mp4", "video/mp4", MAX_VIDEO_UPLOAD_SIZE + 1);
    await expect(uploadVideo(file, PAGE_ID)).rejects.toThrow(/File too large/);
  });

  it("throws an UploadError carrying a friendly userMessage for an unsupported type", async () => {
    const file = makeFile("clip.avi", "video/avi");
    await expect(uploadVideo(file, PAGE_ID)).rejects.toBeInstanceOf(UploadError);
    await uploadVideo(file, PAGE_ID).catch((e: unknown) => {
      expect(e).toBeInstanceOf(UploadError);
      expect((e as UploadError).userMessage).toMatch(/MP4 or WebM/);
    });
  });

  it("uses R2 for video when presigned URL is available", async () => {
    mockToken();
    mockUploadUrlResponse({
      configured: true,
      uploadUrl: "https://r2.example.com/vid",
      publicUrl: "https://cdn.example.com/vid.mp4",
    });
    mockR2Put(true);

    const file = makeFile("clip.mp4", "video/mp4");
    const result = await uploadVideo(file, PAGE_ID);

    expect(result.url).toBe("https://cdn.example.com/vid.mp4");
  });

  it("throws for video when no token", async () => {
    mockNoToken();

    const file = makeFile("clip.webm", "video/webm");
    await expect(uploadVideo(file, PAGE_ID)).rejects.toThrow(/signed in/);
  });

  it("throws when the R2 PUT fails for video", async () => {
    mockToken();
    mockUploadUrlResponse({
      configured: true,
      uploadUrl: "https://r2.example.com/vid",
      publicUrl: "https://cdn.example.com/vid.mp4",
    });
    mockR2Put(false, 500);

    const file = makeFile("clip.mp4", "video/mp4");
    await expect(uploadVideo(file, PAGE_ID)).rejects.toThrow(/Upload failed \(HTTP 500\)/);
  });
});

// ---------------------------------------------------------------------------
// uploadFile
// ---------------------------------------------------------------------------

describe("uploadFile", () => {
  it("throws for unsupported file types", async () => {
    const file = makeFile("script.js", "application/javascript");
    await expect(uploadFile(file, PAGE_ID)).rejects.toThrow(/Unsupported file type/);
  });

  it("throws when the file exceeds MAX_FILE_UPLOAD_SIZE", async () => {
    const file = makeFile("big.pdf", "application/pdf", MAX_FILE_UPLOAD_SIZE + 1);
    await expect(uploadFile(file, PAGE_ID)).rejects.toThrow(/File too large/);
  });

  it("throws an UploadError with a friendly userMessage for an unsupported type", async () => {
    const file = makeFile("script.js", "application/javascript");
    await uploadFile(file, PAGE_ID).catch((e: unknown) => {
      expect(e).toBeInstanceOf(UploadError);
      expect((e as UploadError).userMessage).toMatch(/isn't supported/);
    });
  });

  it("uses R2 for generic files when presigned URL is available", async () => {
    mockToken();
    mockUploadUrlResponse({
      configured: true,
      uploadUrl: "https://r2.example.com/doc",
      publicUrl: "https://cdn.example.com/doc.pdf",
    });
    mockR2Put(true);

    const file = makeFile("report.pdf", "application/pdf");
    const result = await uploadFile(file, PAGE_ID);

    expect(result.url).toBe("https://cdn.example.com/doc.pdf");
  });

  it("throws for generic files when no token", async () => {
    mockNoToken();

    const file = makeFile("data.csv", "text/csv");
    await expect(uploadFile(file, PAGE_ID)).rejects.toThrow(/signed in/);
  });

  it("sends Authorization header with Bearer token to upload-url endpoint", async () => {
    mockToken("my-access-token");
    // Unconfigured response → uploadToR2 throws, but the fetch call is still made first.
    mockUploadUrlResponse({ configured: false });

    const file = makeFile("sheet.csv", "text/csv");
    await expect(uploadFile(file, PAGE_ID)).rejects.toThrow(/not configured/);

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/upload-url",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer my-access-token",
        }),
      }),
    );
  });

  it("sends pageId and content-type — never a caller-chosen path — in the upload-url body", async () => {
    mockToken();
    mockUploadUrlResponse({ configured: false });

    const file = makeFile("archive.zip", "application/zip");
    await expect(uploadFile(file, PAGE_ID)).rejects.toThrow(/not configured/);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body.pageId).toBe(PAGE_ID);
    expect(body.contentType).toBe("application/zip");
    // The prefix is server-derived; a `path` field would reopen the shared-bucket hole.
    expect(body).not.toHaveProperty("path");
  });

  it("refuses to upload without a page id instead of falling back to a shared prefix", async () => {
    mockToken();

    const file = makeFile("photo.jpg", "image/jpeg");
    await expect(uploadImage(file, undefined)).rejects.toBeInstanceOf(UploadError);
    await expect(uploadVideo(makeFile("clip.mp4", "video/mp4"), "")).rejects.toThrow(/without a page id/);
    await expect(uploadFile(file, undefined)).rejects.toThrow(/without a page id/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("surfaces a permission error when the server rejects the page", async () => {
    mockToken();
    fetchMock.mockResolvedValueOnce({ ok: false, status: 403, json: () => Promise.resolve({}) });

    const file = makeFile("photo.jpg", "image/jpeg");
    await expect(uploadImage(file, PAGE_ID)).rejects.toThrow(/no permission/);
  });

  it("passes the page id along to the transcode enqueue after a video upload", async () => {
    mockToken();
    mockUploadUrlResponse({
      configured: true,
      uploadUrl: "https://r2.example.com/vid",
      publicUrl: "https://cdn.example.com/vid.mp4",
    });
    mockR2Put(true);
    fetchMock.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({}) });

    await uploadVideo(makeFile("clip.mp4", "video/mp4"), PAGE_ID);

    const transcodeCall = fetchMock.mock.calls.find(
      (call) => call[0] === "/api/v1/transcode-video",
    ) as [string, RequestInit] | undefined;
    expect(transcodeCall).toBeDefined();
    const body = JSON.parse(transcodeCall?.[1].body as string) as Record<string, unknown>;
    expect(body.pageId).toBe(PAGE_ID);
    expect(body.url).toBe("https://cdn.example.com/vid.mp4");
  });

  it("sends pageId with the image-variant enqueue and skips it without one", async () => {
    mockToken();
    fetchMock.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({}) });

    await enqueueImageVariants(PAGE_ID, ["https://cdn.example.com/a.jpg"]);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/v1/generate-image-variants");
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body).toEqual({ pageId: PAGE_ID, urls: ["https://cdn.example.com/a.jpg"] });

    fetchMock.mockClear();
    await enqueueImageVariants(undefined, ["https://cdn.example.com/a.jpg"]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// uploadErrorMessage
// ---------------------------------------------------------------------------

describe("uploadErrorMessage", () => {
  it("returns the friendly userMessage for an UploadError", () => {
    const err = new UploadError("Upload failed (HTTP 403).", "Please try again in a moment.");
    expect(uploadErrorMessage(err)).toBe("Please try again in a moment.");
  });

  it("returns the generic fallback (not the raw message) for a non-UploadError", () => {
    expect(uploadErrorMessage(new TypeError("Failed to fetch"))).toBe(
      "Upload failed. Please try again.",
    );
  });

  it("honors a custom fallback for unexpected errors", () => {
    expect(uploadErrorMessage("boom", "Could not upload.")).toBe("Could not upload.");
  });
});
