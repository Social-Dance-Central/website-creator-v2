import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ChromeSegmented } from "../ChromeSegmented";

const OPTS = [
  { value: "upload", label: "Upload" },
  { value: "url", label: "URL" },
] as const;

describe("ChromeSegmented", () => {
  it("is a radiogroup with one tab stop (only the active radio is tabbable)", () => {
    render(<ChromeSegmented ariaLabel="Image source" value="upload" onChange={() => {}} options={[...OPTS]} />);
    expect(screen.getByRole("radiogroup", { name: "Image source" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Upload" })).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("radio", { name: "URL" })).toHaveAttribute("tabindex", "-1");
  });

  it("reflects selection via aria-checked", () => {
    render(<ChromeSegmented ariaLabel="Image source" value="url" onChange={() => {}} options={[...OPTS]} />);
    expect(screen.getByRole("radio", { name: "URL" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "Upload" })).toHaveAttribute("aria-checked", "false");
  });

  it("moves selection with arrow keys", () => {
    const onChange = vi.fn();
    render(<ChromeSegmented ariaLabel="Image source" value="upload" onChange={onChange} options={[...OPTS]} />);
    fireEvent.keyDown(screen.getByRole("radio", { name: "Upload" }), { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalledWith("url");
  });

  it("selects on click", () => {
    const onChange = vi.fn();
    render(<ChromeSegmented ariaLabel="Image source" value="upload" onChange={onChange} options={[...OPTS]} />);
    fireEvent.click(screen.getByRole("radio", { name: "URL" }));
    expect(onChange).toHaveBeenCalledWith("url");
  });
});
