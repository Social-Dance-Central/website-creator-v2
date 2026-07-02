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

// Supabase storage stub
const storageUpload = vi.fn();
const storageGetPublicUrl = vi.fn();
const storageFromStub = vi.fn(() => ({
  upload: storageUpload,
  getPublicUrl: storageGetPublicUrl,
}));

const getSession = vi.fn();

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => ({
    auth: { getSession },
    storage: { from: storageFromStub },
  }),
}));

// Global fetch stub
const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

beforeEach(() => {
  vi.clearAllMocks();
});

import { uploadImage, uploadVideo, uploadFile } from "@/lib/media-upload";
import {
  MAX_IMAGE_UPLOAD_SIZE,
  MAX_VIDEO_UPLOAD_SIZE,
  MAX_FILE_UPLOAD_SIZE,
} from "@/constants/limits";

// Helpers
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

function mockSupabaseUpload(error: null | { message: string } = null) {
  storageUpload.mockResolvedValueOnce({ error });
  storageGetPublicUrl.mockReturnValueOnce({
    data: { publicUrl: "https://storage.example.com/media/path/file.jpg" },
  });
}

// ---------------------------------------------------------------------------
// uploadImage
// ---------------------------------------------------------------------------

describe("uploadImage", () => {
  it("throws for unsupported image types", async () => {
    const file = makeFile("doc.pdf", "application/pdf");
    await expect(uploadImage(file, "pages/p1")).rejects.toThrow(/Unsupported image type/);
  });

  it("throws when the file exceeds MAX_IMAGE_UPLOAD_SIZE", async () => {
    const file = makeFile("big.jpg", "image/jpeg", MAX_IMAGE_UPLOAD_SIZE + 1);
    await expect(uploadImage(file, "pages/p1")).rejects.toThrow(/File too large/);
  });

  it("uses R2 when a presigned URL is available", async () => {
    mockToken();
    mockUploadUrlResponse({
      configured: true,
      uploadUrl: "https://r2.example.com/put",
      publicUrl: "https://cdn.example.com/file.jpg",
    });
    mockR2Put(true);

    const file = makeFile("photo.jpg", "image/jpeg");
    const result = await uploadImage(file, "pages/p1");

    expect(result.url).toBe("https://cdn.example.com/file.jpg");
    expect(result.filename).toBe("photo.jpg");
    // Supabase storage should not be touched
    expect(storageUpload).not.toHaveBeenCalled();
  });

  it("falls back to Supabase storage when no auth token exists", async () => {
    mockNoToken();
    mockSupabaseUpload(null);

    const file = makeFile("photo.png", "image/png");
    const result = await uploadImage(file, "pages/p1");

    expect(storageUpload).toHaveBeenCalledWith(
      expect.stringContaining("photo.png"),
      file,
      expect.objectContaining({ contentType: "image/png", upsert: true }),
    );
    expect(result.url).toBe("https://storage.example.com/media/path/file.jpg");
  });

  it("falls back to Supabase when the upload-url endpoint returns a non-ok response", async () => {
    mockToken();
    fetchMock.mockResolvedValueOnce({ ok: false });
    mockSupabaseUpload(null);

    const file = makeFile("photo.gif", "image/gif");
    const result = await uploadImage(file, "pages/p1");

    expect(storageUpload).toHaveBeenCalled();
    expect(result.filename).toBe("photo.gif");
  });

  it("falls back to Supabase when configured=false in the upload-url response", async () => {
    mockToken();
    mockUploadUrlResponse({ configured: false });
    mockSupabaseUpload(null);

    const file = makeFile("photo.webp", "image/webp");
    await uploadImage(file, "pages/p1");

    expect(storageUpload).toHaveBeenCalled();
  });

  it("throws when Supabase storage upload errors", async () => {
    mockNoToken();
    mockSupabaseUpload({ message: "quota exceeded" });

    const file = makeFile("photo.jpg", "image/jpeg");
    await expect(uploadImage(file, "pages/p1")).rejects.toThrow(/quota exceeded/);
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
    // tryR2Upload throws; uploadImage catches it and falls back to Supabase
    // The .catch(() => null) in uploadImage swallows the throw so Supabase is tried.
    // Confirm Supabase is called as fallback.
    mockSupabaseUpload(null);
    const result = await uploadImage(file, "pages/p1");
    expect(storageUpload).toHaveBeenCalled();
    expect(result).toBeDefined();
  });

  it("sanitizes special characters in the filename", async () => {
    mockNoToken();
    mockSupabaseUpload(null);

    // "my photo (1).jpg" → spaces and parentheses each become "_", consecutive
    // underscores are collapsed to one → "my_photo_1_.jpg"
    const file = makeFile("my photo (1).jpg", "image/jpeg");
    const result = await uploadImage(file, "pages/p1");

    expect(result.filename).toBe("my_photo_1_.jpg");
    expect(storageUpload).toHaveBeenCalledWith(
      expect.stringContaining("my_photo_1_.jpg"),
      expect.anything(),
      expect.anything(),
    );
  });
});

// ---------------------------------------------------------------------------
// uploadVideo
// ---------------------------------------------------------------------------

describe("uploadVideo", () => {
  it("throws for unsupported video types", async () => {
    const file = makeFile("clip.avi", "video/avi");
    await expect(uploadVideo(file, "pages/p1")).rejects.toThrow(/Unsupported video type/);
  });

  it("throws when the file exceeds MAX_VIDEO_UPLOAD_SIZE", async () => {
    const file = makeFile("big.mp4", "video/mp4", MAX_VIDEO_UPLOAD_SIZE + 1);
    await expect(uploadVideo(file, "pages/p1")).rejects.toThrow(/File too large/);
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
    const result = await uploadVideo(file, "pages/p1");

    expect(result.url).toBe("https://cdn.example.com/vid.mp4");
    expect(storageUpload).not.toHaveBeenCalled();
  });

  it("falls back to Supabase for video when no token", async () => {
    mockNoToken();
    mockSupabaseUpload(null);

    const file = makeFile("clip.webm", "video/webm");
    const result = await uploadVideo(file, "pages/p1");

    expect(storageUpload).toHaveBeenCalledWith(
      expect.stringContaining("clip.webm"),
      file,
      expect.objectContaining({ contentType: "video/webm" }),
    );
    expect(result).toBeDefined();
  });

  it("throws when Supabase video upload errors", async () => {
    mockNoToken();
    mockSupabaseUpload({ message: "storage full" });

    const file = makeFile("clip.mp4", "video/mp4");
    await expect(uploadVideo(file, "pages/p1")).rejects.toThrow(/storage full/);
  });
});

// ---------------------------------------------------------------------------
// uploadFile
// ---------------------------------------------------------------------------

describe("uploadFile", () => {
  it("throws for unsupported file types", async () => {
    const file = makeFile("script.js", "application/javascript");
    await expect(uploadFile(file, "pages/p1")).rejects.toThrow(/Unsupported file type/);
  });

  it("throws when the file exceeds MAX_FILE_UPLOAD_SIZE", async () => {
    const file = makeFile("big.pdf", "application/pdf", MAX_FILE_UPLOAD_SIZE + 1);
    await expect(uploadFile(file, "pages/p1")).rejects.toThrow(/File too large/);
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
    const result = await uploadFile(file, "pages/p1");

    expect(result.url).toBe("https://cdn.example.com/doc.pdf");
    expect(storageUpload).not.toHaveBeenCalled();
  });

  it("falls back to Supabase for generic files when no token", async () => {
    mockNoToken();
    mockSupabaseUpload(null);

    const file = makeFile("data.csv", "text/csv");
    const result = await uploadFile(file, "pages/p1");

    expect(storageUpload).toHaveBeenCalledWith(
      expect.stringContaining("data.csv"),
      file,
      expect.objectContaining({ contentType: "text/csv" }),
    );
    expect(result).toBeDefined();
  });

  it("throws when Supabase file upload errors", async () => {
    mockNoToken();
    mockSupabaseUpload({ message: "unauthorized" });

    const file = makeFile("doc.pdf", "application/pdf");
    await expect(uploadFile(file, "pages/p1")).rejects.toThrow(/unauthorized/);
  });

  it("sends Authorization header with Bearer token to upload-url endpoint", async () => {
    mockToken("my-access-token");
    // Return unconfigured so it falls back to Supabase (we only care about the fetch call)
    mockUploadUrlResponse({ configured: false });
    mockSupabaseUpload(null);

    const file = makeFile("sheet.csv", "text/csv");
    await uploadFile(file, "pages/p1");

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/upload-url",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer my-access-token",
        }),
      }),
    );
  });

  it("sends the correct content-type and path in the upload-url request body", async () => {
    mockToken();
    mockUploadUrlResponse({ configured: false });
    mockSupabaseUpload(null);

    const file = makeFile("archive.zip", "application/zip");
    await uploadFile(file, "pages/p1/files");

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { path: string; contentType: string };
    expect(body.path).toBe("pages/p1/files");
    expect(body.contentType).toBe("application/zip");
  });
});
