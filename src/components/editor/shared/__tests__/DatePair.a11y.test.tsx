/**
 * DatePair / DateBox accessibility tests (§10 rule 10 — labels).
 *
 * Both date boxes are native `<input type="date">` with the visible
 * empty-state overlay ("Add start"/"Add end") rendered aria-hidden — the
 * accessible name comes entirely from `aria-label`, so this guards that each
 * box keeps a distinct, non-empty accessible name.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import { DatePair, DateBox } from "../DatePair";

describe("DatePair accessibility", () => {
  it("has no axe violations (empty range)", async () => {
    const { container } = render(
      <DatePair
        start={{ value: "", onChange: () => undefined }}
        end={{ value: "", onChange: () => undefined }}
      />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations (populated range)", async () => {
    const { container } = render(
      <DatePair
        start={{ value: "2026-09-01", onChange: () => undefined }}
        end={{ value: "2026-09-05", onChange: () => undefined }}
      />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("gives both boxes distinct, non-empty accessible names by default", () => {
    render(
      <DatePair
        start={{ value: "", onChange: () => undefined }}
        end={{ value: "", onChange: () => undefined }}
      />,
    );
    expect(screen.getByLabelText("Start date")).toBeInTheDocument();
    expect(screen.getByLabelText("End date")).toBeInTheDocument();
  });

  it("supports custom labels (e.g. Countdown's own copy)", () => {
    render(
      <DatePair
        start={{ value: "", onChange: () => undefined }}
        end={{ value: "", onChange: () => undefined }}
        startLabel="Countdown start"
        endLabel="Countdown end"
      />,
    );
    expect(screen.getByLabelText("Countdown start")).toBeInTheDocument();
    expect(screen.getByLabelText("Countdown end")).toBeInTheDocument();
  });

  it("the empty-state overlay text is decorative (aria-hidden), not the accessible name", () => {
    const { container } = render(
      <DateBox value="" onChange={() => undefined} label="Start date" placeholder="Add start" />,
    );
    const overlay = screen.getByText("Add start");
    expect(overlay).toHaveAttribute("aria-hidden");
    expect(container.querySelector("input")).toHaveAttribute("aria-label", "Start date");
  });
});
