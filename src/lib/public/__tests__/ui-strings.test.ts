import { describe, it, expect } from "vitest";
import { BASE_UI_STRINGS, t, tf } from "../ui-strings";
import { APP_UI_STRINGS } from "../ui-strings-app";
import { ACCOUNT_UI_STRINGS } from "../ui-strings-account";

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

  // The Notifications-family languages: every festival-app table (the app strings, the Accounts plugin's
  // and the base `notify*` keys of the inbox / popup / reminders) is written in all eight.
  const APP_FAMILY: Record<string, Record<string, Record<string, string>>> = {
    "APP_UI_STRINGS": APP_UI_STRINGS,
    "ACCOUNT_UI_STRINGS": ACCOUNT_UI_STRINGS,
    "BASE_UI_STRINGS (notify*)": Object.fromEntries(Object.entries(BASE_UI_STRINGS).filter(([key]) => key.startsWith("notify"))),
    // The site chrome's accessible names (menu, language switcher, cookie banner, gallery).
    "BASE_UI_STRINGS (chrome*)": Object.fromEntries(Object.entries(BASE_UI_STRINGS).filter(([key]) => key.startsWith("chrome"))),
  };

  it.each(Object.keys(APP_FAMILY))("%s covers en, es, ca, fr, de, it, pt and nl for every key, with the same placeholders in every language", (name) => {
    const tables = Object.entries(APP_FAMILY[name] ?? {});
    expect(tables.length).toBeGreaterThan(0);
    for (const [key, table] of tables) {
      const holders = (table.en?.match(/\{\w+\}/g) ?? []).sort();
      for (const lang of ["es", "ca", "fr", "de", "it", "pt", "nl"] as const) {
        const value = table[lang];
        expect(value, `${key}.${lang}`).toBeTruthy();
        // Spanish/Catalan/etc. may reword, but never drop or rename a placeholder.
        expect((value?.match(/\{\w+\}/g) ?? []).sort(), `${key}.${lang} placeholders`).toEqual(holders);
      }
    }
  });

  it("the base notify* guard sees the inbox keys (it is not an empty filter)", () => {
    expect(Object.keys(APP_FAMILY["BASE_UI_STRINGS (notify*)"] ?? {}).length).toBeGreaterThan(15);
  });

  it("the chrome* guard sees the site-chrome labels (it is not an empty filter)", () => {
    expect(Object.keys(APP_FAMILY["BASE_UI_STRINGS (chrome*)"] ?? {}).length).toBeGreaterThan(10);
  });

  it("never reads the object prototype through a hostile language code", () => {
    expect(t("scoreboard", "constructor")).toBe("Scoreboard");
    expect(t("scoreboard", "__proto__")).toBe("Scoreboard");
    expect(t("scoreboard", "toString-x")).toBe("Scoreboard");
  });
});
