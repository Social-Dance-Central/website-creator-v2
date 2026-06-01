import { isV1Export, convertV1Export, type RawSection } from "@/lib/v1-import";

// A trimmed slice modelled on the real RoleRotation v1 export: one page anchor,
// a sub-page child button-with-form, and a sub-page child image-with-text+FAQ.
const V1_FIXTURE = {
  exportVersion: "1.0",
  sectionCount: 4,
  sections: [
    {
      id: 1000,
      show: true,
      type: "about",
      label: "Sobre nosotros",
      layout: "card",
      content: { text: "<p>Hola</p>" },
      page_slug: "sobre-nosotros",
      navigation_mode: "page",
      sort_order: 0,
    },
    {
      id: 2000,
      show: true,
      type: "button",
      label: "Contáctanos",
      layout: "full-width",
      content: {
        buttonType: "whatsapp",
        buttonLabel: "Escríbenos",
        buttonTarget: "+34 600 000 000",
        formTitle: "Apúntate",
        submitLabel: "Reservar",
        notificationEmail: "x@example.com",
        fields: [{ id: "field_1", type: "text", label: "Nombre", required: true }],
        spamProtection: { enableHoneypot: true },
      },
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: 1000,
      sort_order: 1,
    },
    {
      id: 3000,
      show: true,
      type: "image",
      label: "Horario",
      layout: "card-half",
      content: {
        image: "https://example.com/a.jpg",
        altText: "alt",
        text: "<p>Miércoles a las 18:00</p>",
        items: [{ title: "¿Pregunta?", content: "<p>Respuesta</p>" }],
        highlights: [{ icon: "sparkles", text: "<p>dup</p>" }],
      },
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: 1000,
      sort_order: 2,
    },
    {
      id: 4000,
      show: true,
      type: "about",
      label: "Spacer",
      layout: "full-width",
      content: { text: "<p> </p>" },
      navigation_mode: "menu",
      sort_order: 3,
    },
  ],
};

describe("isV1Export", () => {
  it("detects the exportVersion marker", () => {
    expect(isV1Export(V1_FIXTURE)).toBe(true);
  });

  it("detects numeric section ids without a marker", () => {
    expect(isV1Export({ sections: [{ id: 123, type: "about" }] })).toBe(true);
    expect(isV1Export([{ id: 123, type: "about" }])).toBe(true);
  });

  it("returns false for a v2 native export (string ids, no marker)", () => {
    const v2 = { version: 1, sections: [{ id: "uuid-1", type: "about" }] };
    expect(isV1Export(v2)).toBe(false);
    expect(isV1Export([{ id: "uuid-1", type: "about" }])).toBe(false);
  });
});

describe("convertV1Export", () => {
  const out: RawSection[] = convertV1Export(V1_FIXTURE);
  const byType = (t: string) => out.filter((s) => s.type === t);

  it("splits a button-with-fields into a button + a form", () => {
    const buttons = byType("button");
    const forms = byType("form");
    expect(buttons).toHaveLength(1);
    expect(forms).toHaveLength(1);
    // Button keeps only CTA content; form carries the fields.
    expect(buttons[0]!.content).not.toHaveProperty("fields");
    expect((forms[0]!.content as RawSection).fields).toBeDefined();
    expect((forms[0]!.content as RawSection).formTitle).toBe("Apúntate");
  });

  it("keeps the split-off form inside the same sub-page (inherited hidden_parent_id)", () => {
    const form = byType("form")[0]!;
    expect(form.navigation_mode).toBe("hidden");
    expect(form.hidden_location).toBe("parent");
    // References point at the original (stringified) anchor id until remap.
    expect(form.hidden_parent_id).toBe("1000");
  });

  it("splits an image-with-text+items into image + about + info", () => {
    expect(byType("image")).toHaveLength(1);
    // about: one from the image's text (the spacer about is blank → primary kept,
    // but blank-text does not spawn extras).
    const abouts = byType("about");
    const infos = byType("info");
    expect(abouts.length).toBeGreaterThanOrEqual(2); // anchor about + spacer about + image-text about
    expect(infos).toHaveLength(1);
    expect((infos[0]!.content as RawSection).items).toBeDefined();
  });

  it("does NOT emit separate highlights sections from embedded highlights", () => {
    expect(byType("highlights")).toHaveLength(0);
  });

  it("does not spawn an about extra from blank placeholder text", () => {
    // The spacer (id 4000) about text is "<p> </p>" → no extra about from it.
    // Its primary about is still present and keeps its (blank) text.
    const spacer = out.find((s) => s.id === "4000");
    expect(spacer?.type).toBe("about");
    // No synthetic extra ids derived from the spacer.
    expect(out.some((s) => String(s.id).startsWith("4000__"))).toBe(false);
  });

  it("stringifies the page anchor id and preserves its nav role", () => {
    const anchor = out.find((s) => s.id === "1000");
    expect(anchor?.navigation_mode).toBe("page");
    expect(anchor?.page_slug).toBe("sobre-nosotros");
  });
});
