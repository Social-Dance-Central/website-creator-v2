import { describe, it, expect } from "vitest";
import { translationSchema } from "../translation";
import { TRANSLATABLE_PAGE_FIELD_KEYS } from "@/lib/public/translatable-fields";

describe("translationSchema", () => {
  it("accepts every page-level translatable field key as an optional string", () => {
    const raw = Object.fromEntries(
      TRANSLATABLE_PAGE_FIELD_KEYS.map((key) => [key, `translated-${key}`]),
    );

    const result = translationSchema.parse(raw);
    for (const key of TRANSLATABLE_PAGE_FIELD_KEYS) {
      expect(result[key]).toBe(`translated-${key}`);
    }
  });

  it("accepts an empty object (all fields optional)", () => {
    expect(translationSchema.safeParse({}).success).toBe(true);
  });

  it("accepts a sections record with label/description/content overrides", () => {
    const raw = {
      title: "Titulo",
      sections: {
        "sec-1": {
          label: "Etiqueta",
          description: "Descripcion",
          content: { text: "Hola" },
        },
        "sec-2": {},
      },
    };

    const result = translationSchema.parse(raw);
    expect(result.sections?.["sec-1"]).toEqual({
      label: "Etiqueta",
      description: "Descripcion",
      content: { text: "Hola" },
    });
    expect(result.sections?.["sec-2"]).toEqual({});
  });

  it("rejects a translatable field with the wrong type", () => {
    const result = translationSchema.safeParse({ title: 123 });
    expect(result.success).toBe(false);
  });
});
