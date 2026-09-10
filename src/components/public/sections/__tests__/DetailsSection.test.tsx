import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import DetailsSection from "../DetailsSection";
import { toCustomDetails } from "@/lib/public/section-items";
import { toStringArray } from "@/lib/public/coerce";

// ---------------------------------------------------------------------------
// Empty state (all props absent)
// ---------------------------------------------------------------------------
describe("DetailsSection — empty state", () => {
  it("renders without crashing when no props are provided", () => {
    const { container } = render(<DetailsSection />);
    expect(container.firstChild).not.toBeNull();
  });

  it("renders an empty grid with no visible list items when all arrays are empty", () => {
    const { queryByRole } = render(<DetailsSection danceStyles={[]} instructors={[]} djs={[]} />);
    // No list items rendered
    expect(queryByRole("listitem")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Dance styles
// ---------------------------------------------------------------------------
describe("DetailsSection — dance styles", () => {
  it("renders the 'Dance Styles' heading when styles are provided", () => {
    const { getByText } = render(<DetailsSection danceStyles={["Salsa", "Bachata"]} />);
    expect(getByText("Dance Styles")).toBeTruthy();
  });

  it("renders each dance style as a list item", () => {
    const { getByText } = render(<DetailsSection danceStyles={["Salsa", "Bachata"]} />);
    expect(getByText("Salsa")).toBeTruthy();
    expect(getByText("Bachata")).toBeTruthy();
  });

  it("ignores non-string entries in danceStyles", () => {
    const { queryByText } = render(<DetailsSection danceStyles={toStringArray([42, null, "Kizomba"])} />);
    expect(queryByText("Kizomba")).toBeTruthy();
    // No rendering of the non-string values
    expect(queryByText("42")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Instructors
// ---------------------------------------------------------------------------
describe("DetailsSection — instructors", () => {
  it("renders the 'Instructors' heading when instructors are provided", () => {
    const { getByText } = render(<DetailsSection instructors={["Alice", "Bob"]} />);
    expect(getByText("Instructors")).toBeTruthy();
  });

  it("renders each instructor name", () => {
    const { getByText } = render(<DetailsSection instructors={["Alice", "Bob"]} />);
    expect(getByText("Alice")).toBeTruthy();
    expect(getByText("Bob")).toBeTruthy();
  });

  it("does NOT render the 'Instructors' heading when the array is empty", () => {
    const { queryByText } = render(<DetailsSection instructors={[]} />);
    expect(queryByText("Instructors")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// DJs
// ---------------------------------------------------------------------------
describe("DetailsSection — DJs", () => {
  it("renders the 'DJs' heading when DJs are provided", () => {
    const { getByText } = render(<DetailsSection djs={["DJ Smooth"]} />);
    expect(getByText("DJs")).toBeTruthy();
  });

  it("renders each DJ name", () => {
    const { getByText } = render(<DetailsSection djs={["DJ Smooth", "DJ Vibe"]} />);
    expect(getByText("DJ Smooth")).toBeTruthy();
    expect(getByText("DJ Vibe")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Dress code
// ---------------------------------------------------------------------------
describe("DetailsSection — dress code", () => {
  it("renders the 'Dress Code' heading when dressCode is provided", () => {
    const { getByText } = render(<DetailsSection dressCode="Smart casual" />);
    expect(getByText("Dress Code")).toBeTruthy();
  });

  it("renders the dress code text", () => {
    const { getByText } = render(<DetailsSection dressCode="Smart casual" />);
    expect(getByText("Smart casual")).toBeTruthy();
  });

  it("does NOT render the 'Dress Code' heading when dressCode is absent", () => {
    const { queryByText } = render(<DetailsSection />);
    expect(queryByText("Dress Code")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Custom details
// ---------------------------------------------------------------------------
describe("DetailsSection — custom details", () => {
  it("renders a custom detail title and description", () => {
    const details = [{ title: "Venue", description: "Main Hall" }];
    const { getByText } = render(<DetailsSection customDetails={toCustomDetails(details)} />);
    expect(getByText("Venue")).toBeTruthy();
    expect(getByText("Main Hall")).toBeTruthy();
  });

  it("falls back to label/value keys for custom details", () => {
    const details = [{ label: "Capacity", value: "200 people" }];
    const { getByText } = render(<DetailsSection customDetails={toCustomDetails(details)} />);
    expect(getByText("Capacity")).toBeTruthy();
    expect(getByText("200 people")).toBeTruthy();
  });

  it("ignores non-object entries in customDetails", () => {
    const details = ["not-an-object", { title: "VIP", description: "Limited access" }];
    const { getByText } = render(<DetailsSection customDetails={toCustomDetails(details)} />);
    expect(getByText("VIP")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// All sections together
// ---------------------------------------------------------------------------
describe("DetailsSection — combined props", () => {
  it("renders all sections together without crashing", () => {
    const { getByText } = render(
      <DetailsSection
        danceStyles={["Salsa"]}
        instructors={["Alice"]}
        djs={["DJ Smooth"]}
        dressCode="Casual"
        customDetails={[{ title: "Parking", description: "Free" }]}
      />,
    );
    expect(getByText("Dance Styles")).toBeTruthy();
    expect(getByText("Instructors")).toBeTruthy();
    expect(getByText("DJs")).toBeTruthy();
    expect(getByText("Dress Code")).toBeTruthy();
    expect(getByText("Parking")).toBeTruthy();
  });
});
