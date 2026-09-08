/**
 * ColorField accessibility tests (§10 rule 10 — labels).
 *
 * The swatch (`type=color`) and the hex text box each get their own
 * aria-label; the optional visible <Label> is tied to the swatch via
 * htmlFor/id. Covers both the labelled and unlabelled (generic aria-label
 * fallback) call shapes actually used across the editor.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import { ColorField } from "../ColorField";

describe("ColorField accessibility", () => {
  it("has no axe violations with a label", async () => {
    const { container } = render(
      <ColorField
        value="#3b82f6"
        defaultValue="#000000"
        onChange={() => undefined}
        label="Primary Color"
        id="primary-color"
      />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations without a label (generic aria-label fallback)", async () => {
    const { container } = render(
      <ColorField value="#3b82f6" defaultValue="#000000" onChange={() => undefined} />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations with allowUnset + empty value", async () => {
    const { container } = render(
      <ColorField
        value={undefined}
        defaultValue="#6366f1"
        onChange={() => undefined}
        label="Divider"
        allowUnset
      />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("gives the swatch and hex box distinct accessible names", () => {
    render(
      <ColorField value="#3b82f6" defaultValue="#000000" onChange={() => undefined} label="Accent" />,
    );
    expect(screen.getByLabelText("Accent picker")).toBeInTheDocument();
    expect(screen.getByLabelText("Accent hex value")).toBeInTheDocument();
  });

  it("ties the visible label to the swatch via htmlFor/id when id is provided", () => {
    const { container } = render(
      <ColorField
        value="#3b82f6"
        defaultValue="#000000"
        onChange={() => undefined}
        label="Accent"
        id="accent-color"
      />,
    );
    const label = container.querySelector("label")!;
    expect(label.getAttribute("for")).toBe("accent-color");
    expect(label.textContent).toBe("Accent");
  });
});
