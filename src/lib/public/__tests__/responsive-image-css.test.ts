import { describe, it, expect } from "vitest";
import { MOBILE_MAX } from "../responsive-image-css";

describe("MOBILE_MAX", () => {
  it("stops below Tailwind md (767.98px, not 768px)", () => {
    expect(MOBILE_MAX).toBe("767.98px");
  });
});
