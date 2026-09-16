import { useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GalleryUploadTile } from "../GalleryUploadTile";
import { uploadImage, enqueueImageVariants } from "@/lib/media-upload";
import type { GalleryImage } from "@/types";

vi.mock("@/lib/media-upload", () => ({
  uploadImage: vi.fn(),
  enqueueImageVariants: vi.fn(),
  uploadErrorMessage: () => "Please retry this file.",
}));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn() } }));

const observe = vi.fn();
function Harness() {
  const [images, setImages] = useState<GalleryImage[]>([{ url: "existing", caption: "Original" }]);
  return <>
    <button onClick={() => { setImages((prev) => prev.map((img) => ({ ...img, caption: "Edited" }))); }}>Edit captions</button>
    <GalleryUploadTile pageId="page-1" existing={images} apply={(next) => { observe(next); setImages(next); }} logLabel="upload" idleLabel="Upload images" />
  </>;
}
function choose(files: File[]) {
  fireEvent.change(screen.getByLabelText("Upload images"), { target: { files } });
}
function photo(name: string) { return new File(["image"], name, { type: "image/jpeg" }); }
function deferred() {
  let resolve!: (value: { url: string; filename: string }) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<{ url: string; filename: string }>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(enqueueImageVariants).mockResolvedValue([]);
});

describe("GalleryUploadTile", () => {
  it("uploads 1,000 images with four workers and commits every success in selection order", async () => {
    let active = 0;
    let peak = 0;
    vi.mocked(uploadImage).mockImplementation(async (file) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 0));
      active--;
      return { url: `https://cdn.test/${file.name}`, filename: file.name };
    });
    render(<Harness />);
    const files = Array.from({ length: 1000 }, (_, i) => photo(`${String(i)}.jpg`));
    choose(files);
    await waitFor(() => { expect(screen.getByRole("button", { name: "Upload images" })).toBeEnabled(); }, { timeout: 15_000 });
    expect(peak).toBe(4);
    expect(uploadImage).toHaveBeenCalledTimes(1000);
    expect(observe).toHaveBeenCalledTimes(1000);
    expect(observe.mock.calls[0]?.[0]).toHaveLength(2);
    const images = observe.mock.lastCall?.[0] as GalleryImage[];
    expect(images.map((image) => image.url)).toEqual(["existing", ...files.map((file) => `https://cdn.test/${file.name}`)]);
    expect(images.slice(1).every((image) => typeof image.id === "string")).toBe(true);
    expect(screen.getByRole("status")).toHaveTextContent("1000 of 1000 uploaded");
    expect(enqueueImageVariants).toHaveBeenCalledWith(files.map((file) => `https://cdn.test/${file.name}`), expect.any(AbortSignal));
  }, 20_000);

  it("continues after failure, preserves edits, and retries only failed files in their original positions", async () => {
    const first = deferred();
    const second = deferred();
    const third = deferred();
    vi.mocked(uploadImage).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise).mockReturnValueOnce(third.promise);
    render(<Harness />);
    choose([photo("same.jpg"), photo("same.jpg"), photo("third.jpg")]);
    const names = vi.mocked(uploadImage).mock.calls.map((call) => call[2]?.filename);
    expect(new Set(names).size).toBe(3);
    await act(async () => { third.resolve({ url: "third", filename: "third.jpg" }); });
    expect(observe.mock.lastCall?.[0]).toHaveLength(2);
    fireEvent.click(screen.getByText("Edit captions"));
    await act(async () => {
      first.reject(new Error("network"));
      second.resolve({ url: "second", filename: "same.jpg" });
    });
    expect((observe.mock.lastCall?.[0] as GalleryImage[]).map((img) => img.url)).toEqual(["existing", "second", "third"]);
    vi.mocked(uploadImage).mockResolvedValue({ url: "first", filename: "same.jpg" });
    fireEvent.click(await screen.findByRole("button", { name: "Retry 1 failed image" }));
    await waitFor(() => { expect(screen.getByRole("status")).toHaveTextContent("3 of 3 uploaded"); });
    expect(uploadImage).toHaveBeenCalledTimes(4);
    expect(vi.mocked(uploadImage).mock.calls[3]?.[2]?.filename).toBe(names[0]);
    const images = observe.mock.lastCall?.[0] as GalleryImage[];
    expect(images.map((img) => img.url)).toEqual(["existing", "first", "second", "third"]);
    expect(images.slice(1).every((image) => typeof image.id === "string")).toBe(true);
    expect(images[0]?.caption).toBe("Edited");
    expect(images[3]?.caption).toBe("Edited");
  });

  it("aborts on unmount and never commits to another page after leaving", async () => {
    const pending = deferred();
    vi.mocked(uploadImage).mockReturnValue(pending.promise);
    const { unmount } = render(<Harness />);
    choose([photo("a.jpg")]);
    const signal = vi.mocked(uploadImage).mock.calls[0]?.[2]?.signal;
    unmount();
    expect(signal?.aborted).toBe(true);
    await act(async () => { pending.resolve({ url: "late", filename: "a.jpg" }); });
    expect(observe).not.toHaveBeenCalled();
  });

  it("retries image processing without reuploading originals", async () => {
    vi.mocked(uploadImage).mockResolvedValue({ url: "uploaded", filename: "a.jpg" });
    vi.mocked(enqueueImageVariants).mockResolvedValueOnce(["uploaded"]).mockResolvedValueOnce([]);
    render(<Harness />);
    choose([photo("a.jpg")]);
    fireEvent.click(await screen.findByRole("button", { name: "Retry image processing" }));
    await waitFor(() => { expect(screen.queryByText("Retry image processing")).not.toBeInTheDocument(); });
    expect(uploadImage).toHaveBeenCalledTimes(1);
    expect(enqueueImageVariants).toHaveBeenCalledTimes(2);
  });
});
