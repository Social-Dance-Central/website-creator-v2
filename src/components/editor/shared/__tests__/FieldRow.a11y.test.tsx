/**
 * FieldRow accessibility tests (§10 rules 3, 10 — colour-not-only-cue, labels).
 *
 * Covers:
 *  - Label wiring: visible <label> tied to the control by id, both in "auto id"
 *    mode (htmlFor omitted) and "explicit id" mode (htmlFor supplied — the
 *    common case across the codebase, e.g. SEOPanel/ContentPanel field rows).
 *  - Help text wired via aria-describedby in BOTH modes. This guards a real bug:
 *    FieldRow used to only clone aria-describedby onto the control when
 *    `htmlFor` was omitted, so every call site that both set an explicit
 *    `htmlFor` AND passed `help` (the majority of real usage) rendered help
 *    text that was never programmatically associated with the control.
 *  - Error state: same aria-describedby wiring, plus the AlertCircle icon so
 *    the error is never signalled by red border/text colour alone.
 */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import { FieldRow } from "../FieldRow";
import { Input } from "@/components/ui/input";

describe("FieldRow accessibility", () => {
  it("has no axe violations with a plain labelled control (auto id)", async () => {
    const { container } = render(
      <FieldRow label="Title">
        <Input value="" onChange={() => undefined} />
      </FieldRow>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations with an explicit htmlFor + matching control id", async () => {
    const { container } = render(
      <FieldRow label="Title" htmlFor="title">
        <Input id="title" value="" onChange={() => undefined} />
      </FieldRow>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations with help text", async () => {
    const { container } = render(
      <FieldRow label="Page Title" htmlFor="seo-title" help="50-60 chars recommended">
        <Input id="seo-title" value="" onChange={() => undefined} />
      </FieldRow>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations with error text", async () => {
    const { container } = render(
      <FieldRow label="Email" htmlFor="email" error="Enter a valid email address">
        <Input id="email" value="not-an-email" onChange={() => undefined} />
      </FieldRow>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  describe("label association", () => {
    it("ties the visible label to the control via htmlFor/id (auto id mode)", () => {
      const { container } = render(
        <FieldRow label="Location">
          <Input value="" onChange={() => undefined} />
        </FieldRow>,
      );
      const label = container.querySelector("label")!;
      const input = container.querySelector("input")!;
      expect(label.getAttribute("for")).toBe(input.id);
      expect(input.id).not.toBe("");
    });

    it("ties the visible label to the control via htmlFor/id (explicit id mode)", () => {
      const { container } = render(
        <FieldRow label="Location" htmlFor="location_text">
          <Input id="location_text" value="" onChange={() => undefined} />
        </FieldRow>,
      );
      const label = container.querySelector("label")!;
      const input = container.querySelector("input")!;
      expect(label.getAttribute("for")).toBe("location_text");
      expect(input.id).toBe("location_text");
    });
  });

  describe("help wired via aria-describedby", () => {
    it("wires aria-describedby onto the control in auto id mode", () => {
      const { container } = render(
        <FieldRow label="Keywords" help="Comma-separated keywords">
          <Input value="" onChange={() => undefined} />
        </FieldRow>,
      );
      const input = container.querySelector("input")!;
      const describedId = input.getAttribute("aria-describedby");
      expect(describedId).toBeTruthy();
      const help = container.querySelector(`#${CSS.escape(describedId!)}`);
      expect(help?.textContent).toBe("Comma-separated keywords");
    });

    // Regression test for the fix above: this is the shape used by nearly
    // every real call site (SEOPanel, ContentPanel, AdvancedPanel, …) — an
    // explicit htmlFor alongside help text.
    it("wires aria-describedby onto the control when htmlFor is also explicit", () => {
      const { container } = render(
        <FieldRow
          label="Page Title"
          htmlFor="seo-title"
          help="50-60 chars recommended"
        >
          <Input id="seo-title" value="" onChange={() => undefined} />
        </FieldRow>,
      );
      const input = container.querySelector("input")!;
      const describedId = input.getAttribute("aria-describedby");
      expect(describedId).toBeTruthy();
      const help = container.querySelector(`#${CSS.escape(describedId!)}`);
      expect(help?.textContent).toBe("50-60 chars recommended");
    });

    it("appends to (does not clobber) a control's own aria-describedby", () => {
      const { container } = render(
        <FieldRow label="Field" htmlFor="f" help="Helper copy">
          <Input id="f" aria-describedby="own-hint" value="" onChange={() => undefined} />
        </FieldRow>,
      );
      const input = container.querySelector("input")!;
      const ids = input.getAttribute("aria-describedby")!.split(" ");
      expect(ids).toContain("own-hint");
      expect(ids.length).toBe(2);
    });
  });

  describe("error state", () => {
    it("wires aria-describedby to the error text (explicit htmlFor)", () => {
      const { container } = render(
        <FieldRow label="Email" htmlFor="email" error="Enter a valid email address">
          <Input id="email" value="bad" onChange={() => undefined} />
        </FieldRow>,
      );
      const input = container.querySelector("input")!;
      const describedId = input.getAttribute("aria-describedby");
      expect(describedId).toBeTruthy();
      const errorEl = container.querySelector(`#${CSS.escape(describedId!)}`);
      expect(errorEl?.textContent).toContain("Enter a valid email address");
    });

    it("pairs the error text with a non-colour icon cue (not colour alone)", () => {
      const { container } = render(
        <FieldRow label="Email" htmlFor="email" error="Enter a valid email address">
          <Input id="email" value="bad" onChange={() => undefined} />
        </FieldRow>,
      );
      // AlertCircle is rendered aria-hidden (decorative) alongside the visible
      // error text — the icon + text pairing is the non-colour cue.
      const icon = container.querySelector('[aria-hidden="true"]');
      expect(icon).toBeInTheDocument();
      expect(container.textContent).toContain("Enter a valid email address");
    });

    it("shows error instead of help when both are supplied", () => {
      const { container } = render(
        <FieldRow label="Email" htmlFor="email" help="We'll never share it" error="Enter a valid email address">
          <Input id="email" value="bad" onChange={() => undefined} />
        </FieldRow>,
      );
      expect(container.textContent).toContain("Enter a valid email address");
      expect(container.textContent).not.toContain("We'll never share it");
    });
  });
});
