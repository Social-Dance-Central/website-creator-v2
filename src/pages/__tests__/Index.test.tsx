import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import Index from "@/pages/Index";

function wrap(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe("Index page", () => {
  it("renders the Social Dance Central brand text", () => {
    const { getAllByText } = wrap(<Index />);
    // "SOCIAL" and "CENTRAL" appear inside the heading as separate spans
    expect(getAllByText(/SOCIAL/i).length).toBeGreaterThan(0);
  });

  it("renders the Log In button", () => {
    const { getByRole } = wrap(<Index />);
    expect(getByRole("button", { name: /log in/i })).toBeTruthy();
  });

  it("renders the waitlist link", () => {
    const { getByRole } = wrap(<Index />);
    const link = getByRole("link", { name: /join the waitlist/i });
    expect(link.getAttribute("href")).toBe("https://socialdancecentral.com/");
  });

  it("renders the tagline text", () => {
    const { getByText } = wrap(<Index />);
    expect(getByText(/digital tools for the social dance world/i)).toBeTruthy();
  });
});
