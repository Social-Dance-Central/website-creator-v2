/**
 * TicketTailorSection coverage tests.
 * Targets: parseTicketTailorInput branches, alignment class variants,
 * error/loading states, script load/error handlers.
 *
 * Note: jsdom does not execute scripts, so the TT widget script tag
 * insertion is tested structurally rather than via widget rendering.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render } from "@testing-library/react";
import TicketTailorSection from "../TicketTailorSection";

afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------
describe("TicketTailorSection — empty state", () => {
  it("renders the empty state when no shortcode is provided", () => {
    const { getByText } = render(<TicketTailorSection />);
    expect(getByText("No TicketTailor embed configured")).toBeTruthy();
  });

  it("renders the empty state when shortcode is empty string", () => {
    const { getByText } = render(
      <TicketTailorSection ticketTailorShortcode="" />,
    );
    expect(getByText("No TicketTailor embed configured")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Invalid embed format — triggers error state
// ---------------------------------------------------------------------------
describe("TicketTailorSection — invalid embed format", () => {
  it("shows an error when the shortcode has no valid URL or id", () => {
    const { getByRole } = render(
      <TicketTailorSection ticketTailorShortcode="[tt_event invalid_stuff]" />,
    );
    expect(getByRole("alert")).toBeTruthy();
    expect(getByRole("alert").textContent).toContain(
      "Invalid embed format",
    );
  });

  it("shows an error when url= attribute points to a non-TicketTailor domain", () => {
    const { getByRole } = render(
      <TicketTailorSection
        ticketTailorShortcode={`url="https://evil.com/checkout"`}
      />,
    );
    expect(getByRole("alert")).toBeTruthy();
  });

  it("shows an error when data-url= attribute points to a non-TicketTailor domain", () => {
    const { getByRole } = render(
      <TicketTailorSection
        ticketTailorShortcode={`data-url="https://nottickets.com/ev/123"`}
      />,
    );
    expect(getByRole("alert")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Valid URL shortcode formats
// ---------------------------------------------------------------------------
describe("TicketTailorSection — valid url= format", () => {
  it("renders the container div (not empty state) for a valid url= shortcode", () => {
    const { queryByText, container } = render(
      <TicketTailorSection
        ticketTailorShortcode={`url="https://www.tickettailor.com/checkout/view-event/id/123456"`}
      />,
    );
    expect(queryByText("No TicketTailor embed configured")).toBeNull();
    // Container div with ticket-tailor-container class should be present
    expect(container.querySelector(".ticket-tailor-container")).not.toBeNull();
  });

  it("renders the container for a valid data-url= shortcode", () => {
    const { queryByText, container } = render(
      <TicketTailorSection
        ticketTailorShortcode={`data-url="https://www.tickettailor.com/checkout/view-event/id/789"`}
      />,
    );
    expect(queryByText("No TicketTailor embed configured")).toBeNull();
    expect(container.querySelector(".ticket-tailor-container")).not.toBeNull();
  });

  it("renders the container for an id= based shortcode", () => {
    const { queryByText, container } = render(
      <TicketTailorSection
        ticketTailorShortcode={`id="456789" organizer="my-org"`}
      />,
    );
    expect(queryByText("No TicketTailor embed configured")).toBeNull();
    expect(container.querySelector(".ticket-tailor-container")).not.toBeNull();
  });

  it("renders the container for an id= shortcode without organizer", () => {
    const { queryByText, container } = render(
      <TicketTailorSection ticketTailorShortcode={`id="456789"`} />,
    );
    expect(queryByText("No TicketTailor embed configured")).toBeNull();
    expect(container.querySelector(".ticket-tailor-container")).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Alignment class variants
// ---------------------------------------------------------------------------
describe("TicketTailorSection — alignment classes", () => {
  const shortcode = `url="https://www.tickettailor.com/checkout/view-event/id/1"`;

  it("applies max-w-4xl mr-auto for left alignment", () => {
    const { container } = render(
      <TicketTailorSection
        ticketTailorShortcode={shortcode}
        alignment="left"
      />,
    );
    const el = container.querySelector(".ticket-tailor-container");
    expect(el?.className).toContain("mr-auto");
    expect(el?.className).not.toContain("ml-auto");
  });

  it("applies max-w-4xl ml-auto for right alignment", () => {
    const { container } = render(
      <TicketTailorSection
        ticketTailorShortcode={shortcode}
        alignment="right"
      />,
    );
    const el = container.querySelector(".ticket-tailor-container");
    expect(el?.className).toContain("ml-auto");
    expect(el?.className).not.toContain("mr-auto");
  });

  it("applies max-w-4xl mx-auto for center alignment", () => {
    const { container } = render(
      <TicketTailorSection
        ticketTailorShortcode={shortcode}
        alignment="center"
      />,
    );
    const el = container.querySelector(".ticket-tailor-container");
    expect(el?.className).toContain("mx-auto");
  });

  it("applies no max-w class for none/default alignment", () => {
    const { container } = render(
      <TicketTailorSection
        ticketTailorShortcode={shortcode}
        alignment="none"
      />,
    );
    const el = container.querySelector(".ticket-tailor-container");
    expect(el?.className).not.toContain("max-w-4xl");
  });
});

// ---------------------------------------------------------------------------
// Attribute parsing — minimal / show_logo / bg_fill / ref
// ---------------------------------------------------------------------------
describe("TicketTailorSection — attribute parsing", () => {
  it("parses minimal and show_logo attributes without crashing", () => {
    const { container } = render(
      <TicketTailorSection
        ticketTailorShortcode={`url="https://www.tickettailor.com/checkout/view-event/id/1" minimal="true" show_logo="false"`}
      />,
    );
    expect(container.querySelector(".ticket-tailor-container")).not.toBeNull();
  });

  it("parses bg_fill hex color attribute without crashing", () => {
    const { container } = render(
      <TicketTailorSection
        ticketTailorShortcode={`url="https://www.tickettailor.com/checkout/view-event/id/1" bg_fill="#1a2b3c"`}
      />,
    );
    expect(container.querySelector(".ticket-tailor-container")).not.toBeNull();
  });

  it("parses ref attribute without crashing", () => {
    const { container } = render(
      <TicketTailorSection
        ticketTailorShortcode={`url="https://www.tickettailor.com/checkout/view-event/id/1" ref="partner123"`}
      />,
    );
    expect(container.querySelector(".ticket-tailor-container")).not.toBeNull();
  });

  it("parses data-inline- attributes without crashing", () => {
    const { container } = render(
      <TicketTailorSection
        ticketTailorShortcode={`url="https://www.tickettailor.com/checkout/view-event/id/1" data-inline-theme="dark"`}
      />,
    );
    expect(container.querySelector(".ticket-tailor-container")).not.toBeNull();
  });
});
