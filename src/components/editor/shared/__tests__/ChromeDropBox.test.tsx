import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { FileText } from "lucide-react";
import { ChromeDropBox } from "../ChromeDropBox";

const box = (props: Partial<Parameters<typeof ChromeDropBox>[0]> = {}) => (
  <ChromeDropBox ariaLabel="Upload a file" prompt="Drop a file or" icon={FileText} accept=".pdf" onFile={() => {}} {...props} />
);

describe("ChromeDropBox", () => {
  it("shows the prompt with browse while empty, and keeps the native input sr-only", () => {
    const { container } = render(box());
    expect(screen.getByRole("button", { name: "Upload a file" })).toHaveTextContent("Drop a file or browse");
    const input = container.querySelector('input[type="file"]');
    expect(input).toHaveClass("sr-only");
    expect(input).toHaveAttribute("accept", ".pdf");
  });

  it("shows the file name and Replace once set", () => {
    render(box({ fileName: "list.pdf" }));
    const button = screen.getByRole("button", { name: "Upload a file" });
    expect(button).toHaveTextContent("list.pdf");
    expect(button).toHaveTextContent("Replace");
  });

  it("highlights on drag-over and hands over the dropped file", () => {
    const onFile = vi.fn();
    render(box({ onFile }));
    const button = screen.getByRole("button", { name: "Upload a file" });
    fireEvent.dragOver(button);
    expect(button.className).toContain("border-chrome-accent");
    const file = new File(["x"], "doc.pdf", { type: "application/pdf" });
    fireEvent.drop(button, { dataTransfer: { files: [file] } });
    expect(onFile).toHaveBeenCalledWith(file);
    expect(button.className).not.toContain("bg-chrome-accent-bg");
  });

  it("opens the picker on Enter but not from a key press inside the trailing slot", () => {
    const { container } = render(box({ fileName: "a.pdf", trailing: <button type="button">Remove</button> }));
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    const click = vi.spyOn(input as HTMLInputElement, "click");
    fireEvent.keyDown(screen.getByRole("button", { name: "Remove" }), { key: "Enter" });
    expect(click).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("button", { name: "Upload a file" }), { key: "Enter" });
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("swaps drop-or-browse for a tap prompt on touch screens (CSS pointer-coarse)", () => {
    render(box({ touchPrompt: "Tap to choose an image" }));
    const tap = screen.getByText("Tap to choose an image");
    expect(tap).toHaveClass("hidden", "pointer-coarse:inline");
    expect(screen.getByText(/Drop a file or/).closest("span")).toHaveClass("pointer-coarse:hidden");
  });

  it("defaults the tap prompt to a generic file wording", () => {
    render(box());
    expect(screen.getByText("Tap to choose a file")).toBeInTheDocument();
  });
});
