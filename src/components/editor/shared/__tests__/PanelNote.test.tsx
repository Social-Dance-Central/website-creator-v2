import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { PanelNote, panelNoteClass } from "../PanelNote";

describe("PanelNote", () => {
  it("renders a muted <p> on the chrome help-size token by default", () => {
    render(<PanelNote>Helper text</PanelNote>);
    const el = screen.getByText("Helper text");
    expect(el.tagName).toBe("P");
    expect(el).toHaveClass("text-[length:var(--chrome-help-size)]", "text-chrome-ink-3");
    expect(el.className).not.toContain("11px");
  });

  it("maps tones to the kit's ink colours", () => {
    render(
      <>
        <PanelNote tone="strong">strong</PanelNote>
        <PanelNote tone="danger">danger</PanelNote>
      </>,
    );
    expect(screen.getByText("strong")).toHaveClass("text-chrome-ink-2");
    expect(screen.getByText("danger")).toHaveClass("text-chrome-danger");
  });

  it("supports as=span, merges className and passes attributes through", () => {
    render(
      <PanelNote as="span" className="mt-1" role="alert" data-testid="note" id="n1">
        inline
      </PanelNote>,
    );
    const el = screen.getByTestId("note");
    expect(el.tagName).toBe("SPAN");
    expect(el).toHaveClass("mt-1", "text-[length:var(--chrome-help-size)]");
    expect(el).toHaveAttribute("role", "alert");
    expect(el).toHaveAttribute("id", "n1");
  });

  it("panelNoteClass gives the same cluster for non-text elements", () => {
    expect(panelNoteClass()).toBe("text-[length:var(--chrome-help-size)] text-chrome-ink-3");
    expect(panelNoteClass("strong")).toContain("text-chrome-ink-2");
  });
});
