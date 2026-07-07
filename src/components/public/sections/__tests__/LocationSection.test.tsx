import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import LocationSection from "../LocationSection";

describe("LocationSection — empty state", () => {
  it("renders without crashing when all props are undefined", () => {
    const { container } = render(<LocationSection />);
    expect(container).toBeTruthy();
    // No venue name, no address block
    expect(container.textContent?.trim()).toBe("");
  });
});

describe("LocationSection — venue name", () => {
  it("renders the venue name in an h3 when provided", () => {
    const { getByRole } = render(<LocationSection venueName="Studio Salsa" />);
    expect(getByRole("heading", { level: 3, name: "Studio Salsa" })).toBeTruthy();
  });

  it("does not render the venue block when venueName is undefined", () => {
    const { container } = render(
      <LocationSection address="123 Main St" city="Miami" />,
    );
    expect(container.querySelector("h3")).toBeNull();
  });
});

describe("LocationSection — address block", () => {
  it("renders the address when provided", () => {
    const { getByText } = render(<LocationSection address="123 Main St" />);
    expect(getByText("123 Main St")).toBeTruthy();
  });

  it("renders city and country joined by comma when both are provided", () => {
    const { getByText } = render(
      <LocationSection city="Miami" country="USA" />,
    );
    expect(getByText("Miami, USA")).toBeTruthy();
  });

  it("renders only city when country is undefined", () => {
    const { getByText } = render(<LocationSection city="Miami" />);
    expect(getByText("Miami")).toBeTruthy();
  });

  it("renders only country when city is undefined", () => {
    const { getByText } = render(<LocationSection country="Brazil" />);
    expect(getByText("Brazil")).toBeTruthy();
  });

  it("does not render the address block when address, city and country are all undefined", () => {
    const { container } = render(<LocationSection venueName="Studio" />);
    // Only the venue block is shown; no MapPin icon block
    const paragraphs = container.querySelectorAll("p");
    expect(paragraphs.length).toBe(0);
  });
});

describe("LocationSection — full render", () => {
  it("renders venue name, address, city and country together", () => {
    const { getByText, getByRole } = render(
      <LocationSection
        venueName="Baila Club"
        address="Avenue Brasil 500"
        city="Rio de Janeiro"
        country="Brazil"
      />,
    );
    expect(getByRole("heading", { level: 3, name: "Baila Club" })).toBeTruthy();
    expect(getByText("Avenue Brasil 500")).toBeTruthy();
    expect(getByText("Rio de Janeiro, Brazil")).toBeTruthy();
  });
});
