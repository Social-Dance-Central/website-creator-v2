import { describe, it, expect } from "vitest";
import { getIconComponent } from "@/lib/public/icon-utils";
import { Sparkles, Check, Star } from "lucide-react";

describe("getIconComponent", () => {
  it("returns Sparkles when called with no argument", () => {
    expect(getIconComponent()).toBe(Sparkles);
  });

  it("returns Sparkles when called with undefined", () => {
    expect(getIconComponent(undefined)).toBe(Sparkles);
  });

  it("returns Sparkles for an unknown icon name", () => {
    expect(getIconComponent("nonexistent-icon")).toBe(Sparkles);
  });

  it("returns Sparkles for an empty string", () => {
    expect(getIconComponent("")).toBe(Sparkles);
  });

  it("returns the Check icon for 'check'", () => {
    expect(getIconComponent("check")).toBe(Check);
  });

  it("returns the Star icon for 'star'", () => {
    expect(getIconComponent("star")).toBe(Star);
  });

  it("returns a defined, non-Sparkles component for hyphenated names like 'map-pin'", () => {
    const MapPinIcon = getIconComponent("map-pin");
    expect(MapPinIcon).toBeDefined();
    expect(MapPinIcon).not.toBe(Sparkles);
  });

  it("returns a defined, non-Sparkles component for 'shopping-bag'", () => {
    const icon = getIconComponent("shopping-bag");
    expect(icon).toBeDefined();
    expect(icon).not.toBe(Sparkles);
  });

  it("returns a defined, non-Sparkles component for 'no-smoking'", () => {
    const icon = getIconComponent("no-smoking");
    expect(icon).toBeDefined();
    expect(icon).not.toBe(Sparkles);
  });

  it("returns a non-Sparkles component for every mapped icon name", () => {
    const knownNames = [
      "heart", "zap", "shield", "clock", "calendar", "users", "gift",
      "trophy", "medal", "award", "crown", "gem", "diamond",
      "parking", "car", "bike", "bus", "train", "plane", "ship", "anchor",
      "home", "building", "globe", "accessibility", "wifi", "baby", "dog", "cat",
      "utensils", "coffee", "pizza", "wine", "beer", "music", "camera",
      "sun", "moon", "flame", "droplet", "wind", "mountain", "tree", "flower", "leaf",
      "bell", "mail", "phone", "message", "cross", "thermometer", "pill",
      "dumbbell", "activity", "alert", "info", "help", "lock", "unlock", "key", "eye",
      "graduation", "book", "briefcase", "school", "paintbrush", "palette",
      "pencil", "scissors", "wrench", "settings", "flag", "bookmark",
      "link", "package", "recycle", "percent",
    ];
    for (const name of knownNames) {
      const icon = getIconComponent(name);
      // Lucide icons are forwardRef objects (typeof === 'object'), not plain functions.
      expect(icon, `${name} should be defined`).toBeDefined();
      expect(icon, `${name} should not fall back to Sparkles`).not.toBe(Sparkles);
    }
  });
});
