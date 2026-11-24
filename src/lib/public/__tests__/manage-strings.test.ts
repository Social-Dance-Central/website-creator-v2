import { describe, expect, it } from "vitest";
import { MANAGE_STRING_KEYS, tm, type ManageStringKey } from "../manage-strings";

/** Words that are the same in English, Spanish and Catalan (brand names, loanwords festival teams use as-is). */
const IDENTICAL_OK = new Set<ManageStringKey>([
  "instagram",
  "roleAdmin",
  // "Participants" is the same word in Catalan; "Quest Dancers" and "Staff" are festival role names kept as-is.
  "statsParticipants",
  "statsQuestDancers",
  "statsStaff",
  // URL placeholders are the same in every language.
  "artistWebsitePlaceholder",
  "artistLinkImagePlaceholder",
  // "Urgent" is spelled the same in English and Catalan.
  "annKindUrgent",
]);

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("manage-strings: tm()", () => {
  it("translates, interpolates and falls back to English like ui-strings", () => {
    expect(tm("signInTitle", "es")).toBe("Acceso de organizadores");
    expect(tm("signInTitle", "ca")).toBe("Accés d'organitzadors");
    expect(tm("newWristband", "es", { id: "7K3M9QX2" })).toBe("Pulsera nueva 7K3M9QX2");
    expect(tm("attendeeCount", "en", { count: 2, withBand: 1 })).toBe("2 attendees · 1 with a wristband");
    // Unknown language, missing language, locale with a known base.
    expect(tm("signInTitle", "xx")).toBe("Organizer sign-in");
    expect(tm("signInTitle", undefined)).toBe("Organizer sign-in");
    expect(tm("signInTitle", "es-MX")).toBe("Acceso de organizadores");
    // Placeholders without a value stay visible rather than disappearing.
    expect(tm("newWristband", "en", {})).toBe("New wristband {id}");
  });

  it.each(MANAGE_STRING_KEYS)("%s is translated to Spanish and Catalan with the same placeholders", (key) => {
    const en = tm(key, "en");
    for (const lang of ["es", "ca"]) {
      const text = tm(key, lang);
      expect(placeholders(text), `${key} ${lang}`).toEqual(placeholders(en));
      if (!IDENTICAL_OK.has(key)) expect(text, `${key} ${lang}`).not.toBe(en);
    }
  });
});
