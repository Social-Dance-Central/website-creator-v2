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

  it("accepts every declared section-content-override key as an optional string", () => {
    const contentOverride = {
      title: "Titulo",
      text: "Texto",
      caption: "Leyenda",
      altText: "Alt",
      subtitle: "Subtitulo",
      buttonLabel: "Boton",
      buttonSubtitle: "Sub boton",
      formTitle: "Formulario",
      formDescription: "Descripcion del formulario",
      submitLabel: "Enviar",
      successMessage: "Exito",
      countdownExpiredText: "Expirado",
      enhancedGalleryOverlayText: "Superpuesto",
      htmlContent: "<p>hola</p>",
      scriptContent: "console.log('hola')",
      shortcodeContent: "[shortcode]",
    };
    const raw = { sections: { "sec-1": { content: contentOverride } } };

    const result = translationSchema.parse(raw);
    expect(result.sections?.["sec-1"]?.content).toEqual(contentOverride);
  });

  it("keeps unknown/legacy content-override keys via passthrough (never dropped, never fails)", () => {
    const raw = {
      sections: {
        "sec-1": {
          content: {
            // A legacy / not-yet-declared key.
            buttonAnimate: "pulse",
            // A nested item array (e.g. FAQ/testimonial/gallery items), which
            // stableTranslationItemIds backfills stable ids into in-place.
            items: [{ id: "item-1", question: "Q", answer: "A" }],
          },
        },
      },
    };

    const result = translationSchema.parse(raw);
    expect(result.sections?.["sec-1"]?.content).toEqual(raw.sections["sec-1"].content);
  });

  it("accepts an empty section-content override", () => {
    const result = translationSchema.safeParse({ sections: { "sec-1": { content: {} } } });
    expect(result.success).toBe(true);
    expect(result.success && result.data.sections?.["sec-1"]?.content).toEqual({});
  });
});
