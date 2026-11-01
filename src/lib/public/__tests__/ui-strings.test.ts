import { describe, it, expect } from "vitest";
import { t, tf } from "../ui-strings";
import { APP_UI_STRINGS } from "../ui-strings-app";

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

describe("ui-strings — tf() and the festival-app strings", () => {
  it("fills {placeholders}, leaving unknown ones as written", () => {
    expect(tf("scheduleNoSessionsDay", "es", { day: "viernes" })).toBe("Aún no hay sesiones para viernes.");
    expect(tf("scheduleNoSessionsDay", "en", { day: "Friday" })).toBe("No sessions on Friday yet.");
    expect(tf("shareCountMany", "ca", { count: 3 })).toBe("3 sessions com a imatge d'història d'Instagram.");
    expect(tf("scheduleMyDay", "en", {})).toBe("My {day}");
  });

  it("falls back to English for languages the app strings do not cover", () => {
    expect(t("scoreboard", "ru")).toBe("Scoreboard");
    expect(t("scorePoints", undefined)).toBe("Points");
    expect(t("scorePoints", "pt-BR")).toBe("Pontos");
  });

  it("covers en, es, ca, fr, de, it, pt and nl for every key, with the same placeholders in every language", () => {
    for (const [key, table] of Object.entries(APP_UI_STRINGS)) {
      const en = table.en;
      const holders = (en.match(/\{\w+\}/g) ?? []).sort();
      for (const lang of ["es", "ca", "fr", "de", "it", "pt", "nl"] as const) {
        const value = (table as Record<string, string>)[lang];
        expect(value, `${key}.${lang}`).toBeTruthy();
        // Spanish/Catalan/etc. may reword, but never drop or rename a placeholder.
        expect((value?.match(/\{\w+\}/g) ?? []).sort(), `${key}.${lang} placeholders`).toEqual(holders);
      }
    }
  });
});
