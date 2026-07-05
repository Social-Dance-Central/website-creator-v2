import { describe, it, expect } from "vitest";
import { t } from "../ui-strings";

describe("ui-strings — t()", () => {
  it("returns the localized value for a known language", () => {
    expect(t("mostPopular", "es")).toBe("Más popular");
    expect(t("perMonth", "es")).toBe("/mes");
    expect(t("perYear", "fr")).toBe("/an");
    expect(t("perEvent", "de")).toBe("/Event");
  });

  it("keeps English output byte-for-byte for the default language", () => {
    expect(t("mostPopular", "en")).toBe("Most Popular");
    expect(t("perMonth", "en")).toBe("/month");
    expect(t("perYear", "en")).toBe("/year");
    expect(t("perEvent", "en")).toBe("/event");
  });

  it("falls back to English for an unknown language", () => {
    expect(t("mostPopular", "xx")).toBe("Most Popular");
    expect(t("perMonth", "zz")).toBe("/month");
  });

  it("falls back to English when lang is undefined", () => {
    expect(t("mostPopular", undefined)).toBe("Most Popular");
  });

  it("resolves a full locale via its base subtag", () => {
    expect(t("mostPopular", "pt-BR")).toBe("Mais popular");
    expect(t("perMonth", "es-MX")).toBe("/mes");
  });
});
