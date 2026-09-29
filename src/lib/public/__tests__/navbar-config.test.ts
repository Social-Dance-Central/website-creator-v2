import { describe, it, expect } from "vitest";
import { buildNavbarProps } from "@/lib/public/navbar-config";
import type { Page } from "@/types";

// Focused coverage for the navbar layout resolution added with the navbar-layout
// feature. The rest of buildNavbarProps is exercised implicitly by the navbar
// render/adapter tests; here we pin the new navLayout default + passthrough so a
// missing field can't silently change today's "left" arrangement.
describe("buildNavbarProps navLayout", () => {
  it("defaults to 'left' when the page has no nav_layout", () => {
    expect(buildNavbarProps(undefined).navLayout).toBe("left");
    expect(buildNavbarProps(null).navLayout).toBe("left");
    expect(buildNavbarProps({} as Page).navLayout).toBe("left");
  });

  it("passes each supported layout through unchanged", () => {
    for (const layout of ["left", "split", "centered", "stacked"] as const) {
      expect(buildNavbarProps({ nav_layout: layout } as Page).navLayout).toBe(layout);
    }
  });
});
