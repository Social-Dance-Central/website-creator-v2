import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import DownloadsSection from "../DownloadsSection";
import { toDownloadFiles } from "@/lib/public/section-items";

describe("DownloadsSection", () => {
  it("renders empty state message when no files are provided", () => {
    const { getByText } = render(<DownloadsSection />);
    expect(getByText("No files available for download.")).toBeTruthy();
  });

  it("renders empty state when files array is empty", () => {
    const { getByText } = render(<DownloadsSection files={[]} />);
    expect(getByText("No files available for download.")).toBeTruthy();
  });

  it("renders empty state when all items have no url", () => {
    const { getByText } = render(<DownloadsSection files={toDownloadFiles([{ name: "bad" }])} />);
    expect(getByText("No files available for download.")).toBeTruthy();
  });

  it("renders a download link for each valid file", () => {
    const files = [
      { url: "https://example.com/file1.pdf", name: "Guide" },
      { url: "https://example.com/file2.zip", name: "Assets" },
    ];
    const { getAllByRole } = render(<DownloadsSection files={files} />);
    const links = getAllByRole("link");
    expect(links).toHaveLength(2);
  });

  it("sets href and download attributes on each link", () => {
    const files = [{ url: "https://example.com/report.pdf", name: "Report" }];
    const { getByRole } = render(<DownloadsSection files={files} />);
    const link = getByRole("link");
    expect(link.getAttribute("href")).toBe("https://example.com/report.pdf");
    expect(link.getAttribute("download")).toBe("Report");
  });

  it("opens links in a new tab with rel=noopener noreferrer", () => {
    const files = [{ url: "https://example.com/file.pdf", name: "File" }];
    const { getByRole } = render(<DownloadsSection files={files} />);
    const link = getByRole("link");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("displays the file name when provided", () => {
    const files = [{ url: "https://example.com/f.pdf", name: "My Document" }];
    const { getByText } = render(<DownloadsSection files={files} />);
    expect(getByText("My Document")).toBeTruthy();
  });

  it("falls back to fileName when name is absent", () => {
    const files = [{ url: "https://example.com/f.pdf", fileName: "Fallback Name" }];
    const { getByText } = render(<DownloadsSection files={files} />);
    expect(getByText("Fallback Name")).toBeTruthy();
  });

  it("renders description when provided", () => {
    const files = [
      { url: "https://example.com/f.pdf", name: "Doc", description: "A helpful guide" },
    ];
    const { getByText } = render(<DownloadsSection files={files} />);
    expect(getByText("A helpful guide")).toBeTruthy();
  });

  it("renders human-readable file size in KB for sizes under 1 MB", () => {
    const files = [{ url: "https://example.com/f.pdf", name: "Doc", fileSize: 2048 }];
    const { getByText } = render(<DownloadsSection files={files} />);
    expect(getByText("2.0 KB")).toBeTruthy();
  });

  it("renders human-readable file size in MB for sizes over 1 MB", () => {
    const files = [{ url: "https://example.com/f.pdf", name: "Doc", fileSize: 2 * 1024 * 1024 }];
    const { getByText } = render(<DownloadsSection files={files} />);
    expect(getByText("2.0 MB")).toBeTruthy();
  });

  it("skips null / non-object items in the files array", () => {
    const files = [null, "string", 42, { url: "https://example.com/f.pdf", name: "Good" }];
    const { getAllByRole } = render(<DownloadsSection files={toDownloadFiles(files)} />);
    expect(getAllByRole("link")).toHaveLength(1);
  });
});
