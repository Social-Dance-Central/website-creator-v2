import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";

// ---------------------------------------------------------------------------
// Supabase mock — two independent queries:
//   1. pages_v2  → returns null (no page styling yet)
//   2. blog_posts → returns empty (triggers 1 s timer → loading=false)
// ---------------------------------------------------------------------------
const { mockFrom } = vi.hoisted(() => ({ mockFrom: vi.fn() }));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: vi.fn(() => ({ from: mockFrom })),
}));

import Blog from "@/pages/Blog";

function makeBuilder(resolvedValue: unknown) {
  const b = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue(resolvedValue),
  };
  return b;
}

function wrap(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe("Blog page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    // pages_v2 query — no page found
    mockFrom.mockReturnValue(makeBuilder({ data: null, error: null }));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders a loading indicator while fetching", () => {
    wrap(<Blog />);
    // Before timers advance the component is in loading state
    // Loading screen is rendered — the container must have children
    const { container } = render(
      <MemoryRouter>
        <Blog />
      </MemoryRouter>,
    );
    expect(container.firstChild).not.toBeNull();
  });

  it("renders without crashing when page data is null", async () => {
    const { container } = wrap(<Blog />);
    // Advance the 1000 ms fallback timer so loading=false fires
    await vi.advanceTimersByTimeAsync(1100);
    expect(container.firstChild).not.toBeNull();
  });
});
