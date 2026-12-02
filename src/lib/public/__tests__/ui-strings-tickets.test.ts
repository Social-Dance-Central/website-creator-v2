import { describe, expect, it } from "vitest";
import { TICKET_UI_STRINGS, tt } from "../ui-strings-tickets";

describe("ticket strings", () => {
  it("never translates RoleRotation (a name)", () => {
    for (const lang of Object.keys(TICKET_UI_STRINGS.ticketsRoleRotation)) {
      expect(tt("ticketsRoleRotation", lang)).toBe("RoleRotation");
    }
  });
});
