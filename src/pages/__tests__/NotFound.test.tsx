import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import NotFound from "@/pages/NotFound";

function wrap(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe("NotFound page", () => {
  it("renders the 404 heading", () => {
    const { getByText } = wrap(<NotFound />);
    expect(getByText("404")).toBeTruthy();
  });

  it("renders the dance-floor error message", () => {
    const { getByText } = wrap(<NotFound />);
    expect(
      getByText(/wrong turn on the dance floor/i),
    ).toBeTruthy();
  });

  it("renders the Back to Home button", () => {
    const { getByRole } = wrap(<NotFound />);
    expect(getByRole("button", { name: /back to home/i })).toBeTruthy();
  });
});
