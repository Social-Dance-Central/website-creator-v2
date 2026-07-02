import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";

// Must be hoisted before any imports that might trigger getSupabaseClient
const { mockOnAuthStateChange } = vi.hoisted(() => ({
  mockOnAuthStateChange: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: vi.fn(() => ({
    auth: {
      onAuthStateChange: mockOnAuthStateChange,
    },
  })),
}));

import AuthCallback from "@/pages/AuthCallback";

function wrap(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe("AuthCallback page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default: no event fires, subscription is a no-op
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
  });

  it("renders the processing authentication text while waiting", () => {
    const { getByText } = wrap(<AuthCallback />);
    expect(getByText(/processing authentication/i)).toBeTruthy();
  });

  it("renders a loading spinner", () => {
    const { container } = wrap(<AuthCallback />);
    // Loader2 renders an SVG; confirm the spinner wrapper is present
    expect(container.querySelector("svg")).not.toBeNull();
  });
});
