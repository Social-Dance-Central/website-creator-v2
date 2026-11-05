/**
 * NodeSlugInput — typed characters are folded through the shared slug rules while typing.
 */
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { NodeSlugInput } from "../NodeSlugInput";

function type(value: string) {
  const onChange = vi.fn();
  render(<NodeSlugInput value="" otherSlugs={[]} onChange={onChange} />);
  fireEvent.change(screen.getByPlaceholderText("page-url"), { target: { value } });
  return onChange;
}

describe("NodeSlugInput", () => {
  it("folds accents instead of replacing them with a hyphen (café → cafe)", () => {
    expect(type("café")).toHaveBeenCalledWith("cafe");
  });

  it("keeps a trailing hyphen while the slug is being typed", () => {
    expect(type("my-")).toHaveBeenCalledWith("my-");
  });

  it("turns a typed space or upper case into the slug form", () => {
    expect(type("My ")).toHaveBeenCalledWith("my-");
  });

  it("blocks choosing `manage` anew but only warns when the page already had it", () => {
    const { rerender } = render(<NodeSlugInput value="about" otherSlugs={[]} onChange={vi.fn()} />);
    rerender(<NodeSlugInput value="manage" otherSlugs={[]} onChange={vi.fn()} />);
    expect(screen.getByText('"/manage" is reserved for system use')).toBeInTheDocument();
  });

  it("keeps an existing `manage` slug with a warning, not an error", () => {
    render(<NodeSlugInput value="manage" otherSlugs={[]} onChange={vi.fn()} />);
    expect(screen.queryByText('"/manage" is reserved for system use')).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/wristband scanner/);
  });
});
