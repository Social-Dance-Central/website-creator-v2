import { describe, expect, it } from "vitest";
import { fillPlaceholders, pickLocalized } from "../localized.js";
import { announcementKindLabel } from "../announcement-kinds.js";
import { defaultAllRoomsLabel } from "../session-reminders.js";
import { startsAtTemplate } from "../reminder-plan.js";

const TABLE = { en: "Hello", es: "Hola", pt: "Olá", empty: "" } as const;

describe("pickLocalized", () => {
  it("answers the exact language, then the base subtag, then English", () => {
    expect(pickLocalized(TABLE, "es")).toBe("Hola");
    expect(pickLocalized(TABLE, "pt-BR")).toBe("Olá");
    expect(pickLocalized(TABLE, "es-MX")).toBe("Hola");
    expect(pickLocalized(TABLE, "xx")).toBe("Hello");
    expect(pickLocalized(TABLE, undefined)).toBe("Hello");
    expect(pickLocalized(TABLE, "")).toBe("Hello");
  });

  it("prefers an exact regional entry over its base", () => {
    expect(pickLocalized({ en: "Color", "en-GB": "Colour", pt: "Cor", "pt-PT": "Côr" }, "pt-PT")).toBe("Côr");
    expect(pickLocalized({ en: "Color", "en-GB": "Colour" }, "en-GB")).toBe("Colour");
  });

  it("skips an empty entry and reads only the table's own keys (no prototype access)", () => {
    expect(pickLocalized(TABLE, "empty")).toBe("Hello");
    for (const hostile of ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf-x"]) {
      expect(pickLocalized(TABLE, hostile)).toBe("Hello");
    }
  });
});

describe("fillPlaceholders", () => {
  it("fills {name} from vars, leaves unknown ones as written and stringifies numbers", () => {
    expect(fillPlaceholders("Hi {name}, {n} left, {gone}", { name: "Ana", n: 3 })).toBe("Hi Ana, 3 left, {gone}");
    expect(fillPlaceholders("no holders", { name: "x" })).toBe("no holders");
  });

  it("reads only the vars' own keys", () => {
    expect(fillPlaceholders("{constructor} {toString}", {})).toBe("{constructor} {toString}");
  });
});

describe("every language-table lookup of the app goes through it", () => {
  it("the announcement type names, the reminder line and the all-rooms label agree with pickLocalized and ignore hostile codes", () => {
    for (const lang of ["es", "pt-BR", "nl", "xx", undefined, "constructor", "__proto__"]) {
      expect(announcementKindLabel("urgent", lang)).toBe(pickLocalized({ en: "Urgent", es: "Urgente", pt: "Urgente", nl: "Dringend" }, lang));
    }
    expect(startsAtTemplate("constructor")).toBe("Starts at {time}");
    expect(startsAtTemplate("de-AT")).toBe("Beginnt um {time}");
    expect(defaultAllRoomsLabel("__proto__")).toBe("Main Room");
    expect(defaultAllRoomsLabel("fr-CA")).toBe("Salle principale");
  });
});
