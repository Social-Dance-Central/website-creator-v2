import { isAllowedImageType, isAllowedFileType } from "@/lib/media-upload";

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
});
