/**
 * @file presence.test.ts
 * @description Unit coverage for the pure C4d presence helpers — deterministic
 * color hashing, display-name derivation (never leaking a raw email), and
 * reducing raw Awareness states into the self-excluded, deduped presence list.
 */
import { describe, it, expect } from "vitest";
import {
  colorForUserId,
  deriveDisplayName,
  buildAwarenessIdentity,
  derivePresenceList,
} from "@/lib/editor/yjs/presence";

describe("colorForUserId", () => {
  it("is deterministic for the same id", () => {
    expect(colorForUserId("user-abc")).toBe(colorForUserId("user-abc"));
  });

  it("returns a hex color string", () => {
    expect(colorForUserId("user-abc")).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("varies across different ids (not a constant)", () => {
    const colors = new Set(
      ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"].map(colorForUserId),
    );
    expect(colors.size).toBeGreaterThan(1);
  });
});

describe("deriveDisplayName", () => {
  it("prefers a trimmed metadata name", () => {
    expect(deriveDisplayName("jane@example.com", "  Jane Doe  ")).toBe("Jane Doe");
  });

  it("falls back to the email local-part when no metadata name", () => {
    expect(deriveDisplayName("jane@example.com", undefined)).toBe("jane");
  });

  it("falls back to the email local-part when metadata name is blank", () => {
    expect(deriveDisplayName("jane@example.com", "   ")).toBe("jane");
  });

  it("falls back to 'Editor' when neither is available", () => {
    expect(deriveDisplayName(null, null)).toBe("Editor");
    expect(deriveDisplayName(undefined, undefined)).toBe("Editor");
  });

  it("never returns the raw email (local-part only)", () => {
    const name = deriveDisplayName("jane.doe@example.com", null);
    expect(name).toBe("jane.doe");
    expect(name).not.toContain("@");
  });
});

describe("buildAwarenessIdentity", () => {
  it("combines the derived name and deterministic color", () => {
    const identity = buildAwarenessIdentity({ id: "user-1", email: "jane@example.com" });
    expect(identity).toEqual({
      id: "user-1",
      name: "jane",
      color: colorForUserId("user-1"),
    });
  });

  it("uses the metadata name when present", () => {
    const identity = buildAwarenessIdentity({
      id: "user-1",
      email: "jane@example.com",
      name: "Jane Doe",
    });
    expect(identity.name).toBe("Jane Doe");
  });
});

describe("derivePresenceList", () => {
  it("excludes the local client", () => {
    const states = [
      { clientId: 1, user: { id: "u1", name: "A", color: "#111111" } },
      { clientId: 2, user: { id: "u2", name: "B", color: "#222222" } },
    ];
    const result = derivePresenceList(states, 1);
    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe("u2");
  });

  it("dedupes by user id (same user, two tabs)", () => {
    const states = [
      { clientId: 2, user: { id: "u2", name: "B", color: "#222222" } },
      { clientId: 3, user: { id: "u2", name: "B", color: "#222222" } },
    ];
    const result = derivePresenceList(states, 1);
    expect(result).toHaveLength(1);
    expect(result[0]?.clientId).toBe(2);
  });

  it("drops entries with no user identity yet", () => {
    const states = [
      { clientId: 2 },
      { clientId: 3, user: {} },
      { clientId: 4, user: { id: "u4", name: "D", color: "#444444" } },
    ];
    const result = derivePresenceList(states, 1);
    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe("u4");
  });

  it("returns an empty list when solo", () => {
    const states = [{ clientId: 1, user: { id: "u1", name: "A", color: "#111111" } }];
    expect(derivePresenceList(states, 1)).toEqual([]);
  });

  it("falls back to a derived color when the peer's color field is missing/invalid", () => {
    const states = [{ clientId: 2, user: { id: "u2", name: "B" } }];
    const result = derivePresenceList(states, 1);
    expect(result[0]?.color).toBe(colorForUserId("u2"));
  });

  it("falls back to 'Editor' when the peer's name field is missing/invalid", () => {
    const states = [{ clientId: 2, user: { id: "u2", color: "#222222" } }];
    const result = derivePresenceList(states, 1);
    expect(result[0]?.name).toBe("Editor");
  });
});
