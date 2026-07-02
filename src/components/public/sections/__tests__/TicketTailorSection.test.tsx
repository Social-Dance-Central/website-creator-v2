import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import TicketTailorSection from "../TicketTailorSection";

describe("TicketTailorSection — empty state", () => {
  it("renders a placeholder when no shortcode is provided", () => {
    const { getByText } = render(<TicketTailorSection />);
    expect(getByText("No TicketTailor embed configured")).toBeTruthy();
  });
});

describe("TicketTailorSection — invalid shortcode", () => {
  it("shows an error alert for a shortcode with no valid URL or id", () => {
    const { getByRole } = render(
      <TicketTailorSection ticketTailorShortcode="not-a-valid-shortcode" />,
    );
    const alert = getByRole("alert");
    expect(alert.textContent).toContain("Invalid embed format");
  });

  it("shows an error when url= does not match the TicketTailor domain", () => {
    const { getByRole } = render(
      <TicketTailorSection ticketTailorShortcode='url="https://evil.com/event"' />,
    );
    expect(getByRole("alert").textContent).toContain("Invalid embed format");
  });
});

describe("TicketTailorSection — valid shortcode", () => {
  it("does not show the error alert for a valid data-url shortcode", () => {
    const { queryByRole } = render(
      <TicketTailorSection
        ticketTailorShortcode='data-url="https://www.tickettailor.com/checkout/view-event/id/abc123"'
      />,
    );
    expect(queryByRole("alert")).toBeNull();
  });

  it("does not show the error alert for an id= shortcode", () => {
    const { queryByRole } = render(
      <TicketTailorSection ticketTailorShortcode='id="evt123456"' />,
    );
    expect(queryByRole("alert")).toBeNull();
  });

  it("renders the loading indicator initially for a valid shortcode", () => {
    const { getByText } = render(
      <TicketTailorSection ticketTailorShortcode='id="evt123"' />,
    );
    expect(getByText("Loading tickets...")).toBeTruthy();
  });
});

describe("TicketTailorSection — alignment / width", () => {
  it("applies the max-w-2xl mx-auto class for center alignment", () => {
    const { container } = render(
      <TicketTailorSection
        ticketTailorShortcode='id="evt123"'
        alignment="center"
      />,
    );
    const el = container.querySelector(".max-w-2xl.mx-auto");
    expect(el).not.toBeNull();
  });

  it("applies the max-w-2xl mr-auto class for left alignment", () => {
    const { container } = render(
      <TicketTailorSection
        ticketTailorShortcode='id="evt123"'
        alignment="left"
      />,
    );
    const el = container.querySelector(".max-w-2xl.mr-auto");
    expect(el).not.toBeNull();
  });

  it("applies the max-w-2xl ml-auto class for right alignment", () => {
    const { container } = render(
      <TicketTailorSection
        ticketTailorShortcode='id="evt123"'
        alignment="right"
      />,
    );
    const el = container.querySelector(".max-w-2xl.ml-auto");
    expect(el).not.toBeNull();
  });

  it("applies no max-width constraint when isFullWidth is true", () => {
    const { container } = render(
      <TicketTailorSection
        ticketTailorShortcode='id="evt123"'
        alignment="center"
        isFullWidth={true}
      />,
    );
    // No max-w-2xl should be present
    expect(container.querySelector(".max-w-2xl")).toBeNull();
  });
});
