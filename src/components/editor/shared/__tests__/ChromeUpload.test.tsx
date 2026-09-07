import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ChromeUpload } from "../ChromeUpload";

const HELP = "JPEG, PNG, WebP, GIF or SVG · up to 5 MB";

describe("ChromeUpload", () => {
  it("keeps the native file input in the DOM but sr-only (never 'No file selected')", () => {
    const { container } = render(
      <ChromeUpload label="Hero image" value="" onFile={() => {}} onUrlChange={() => {}} help={HELP} />,
    );
    const input = container.querySelector('input[type="file"]');
    expect(input).not.toBeNull();
    expect(input).toHaveClass("sr-only");
  });

  it("exposes the box as a button with an accessible upload name", () => {
    render(<ChromeUpload label="Hero image" value="" onFile={() => {}} onUrlChange={() => {}} help={HELP} />);
    expect(screen.getByRole("button", { name: "Upload Hero image" })).toBeInTheDocument();
  });

  it("renders the accept/limit help exactly once", () => {
    render(<ChromeUpload label="Hero image" value="" onFile={() => {}} onUrlChange={() => {}} help={HELP} />);
    expect(screen.getAllByText(HELP)).toHaveLength(1);
  });

  it("sets the active drop state on drag-over", () => {
    render(<ChromeUpload label="Hero image" value="" onFile={() => {}} onUrlChange={() => {}} help={HELP} />);
    const box = screen.getByRole("button", { name: "Upload Hero image" });
    expect(box.className).not.toContain("border-chrome-accent");
    fireEvent.dragOver(box);
    expect(box.className).toContain("border-chrome-accent");
  });

  it("switching to URL swaps to a text control without a second help line", () => {
    render(<ChromeUpload label="Hero image" value="" onFile={() => {}} onUrlChange={() => {}} help={HELP} />);
    fireEvent.click(screen.getByRole("radio", { name: "URL" }));
    expect(screen.getByRole("textbox")).toHaveAttribute("type", "url");
    expect(screen.getAllByText(HELP)).toHaveLength(1);
  });

  it("fires onFile when a file is dropped", () => {
    const onFile = vi.fn();
    render(<ChromeUpload label="Hero image" value="" onFile={onFile} onUrlChange={() => {}} help={HELP} />);
    const box = screen.getByRole("button", { name: "Upload Hero image" });
    const file = new File(["x"], "photo.png", { type: "image/png" });
    fireEvent.drop(box, { dataTransfer: { files: [file] } });
    expect(onFile).toHaveBeenCalledWith(file);
  });
});
