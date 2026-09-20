import {
  parseSectionsFromJson,
  exportSectionsToJson,
  remapReferences,
  dedupeImportedSections,
  sectionContentKey,
  type SectionExportPayload,
} from "@/lib/section-transfer";
import type { RawSection } from "@/lib/v1-import";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const V1_EXPORT = {
  exportVersion: "1.0",
  sectionCount: 3,
  sections: [
    {
      id: 1000,
      show: true,
      type: "about",
      label: "Anchor",
      layout: "card",
      content: { text: "<p>Hola</p>" },
      page_slug: "anchor-page",
      navigation_mode: "page",
    },
    {
      id: 2000,
      show: true,
      type: "button",
      label: "CTA",
      layout: "full-width",
      content: {
        buttonType: "whatsapp",
        buttonLabel: "Escríbenos",
        buttonTarget: "+34 600",
        formTitle: "Apúntate",
        notificationEmail: "x@example.com",
        fields: [{ id: "f1", type: "text", label: "Nombre", required: true }],
      },
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: 1000, // numeric — the original validation blocker
    },
    {
      id: 3000,
      show: true,
      type: "image",
      label: "Pic",
      layout: "card-half",
      content: {
        image: "https://example.com/a.jpg",
        text: "<p>Schedule</p>",
        items: [{ title: "Q", content: "<p>A</p>" }],
      },
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: 1000,
    },
  ],
};

describe("parseSectionsFromJson — v1 exports", () => {
  it("imports a v1 export with numeric ids without throwing", () => {
    expect(() => parseSectionsFromJson(JSON.stringify(V1_EXPORT))).not.toThrow();
  });

  it("assigns fresh UUID ids to every section", () => {
    const sections = parseSectionsFromJson(JSON.stringify(V1_EXPORT));
    for (const s of sections) expect(s.id).toMatch(UUID_RE);
  });

  it("remaps children's hidden_parent_id to the anchor's new UUID", () => {
    const sections = parseSectionsFromJson(JSON.stringify(V1_EXPORT));
    const anchor = sections.find((s) => s.navigation_mode === "page");
    expect(anchor).toBeDefined();

    const children = sections.filter((s) => s.hidden_parent_id !== undefined);
    expect(children.length).toBeGreaterThan(0);
    for (const child of children) {
      expect(child.hidden_parent_id).toBe(anchor?.id);
    }
  });

  it("splits the button into a button + a form, both linked to the anchor", () => {
    const sections = parseSectionsFromJson(JSON.stringify(V1_EXPORT));
    const button = sections.find((s) => s.type === "button");
    const form = sections.find((s) => s.type === "form");
    const anchor = sections.find((s) => s.navigation_mode === "page");
    expect(button).toBeDefined();
    expect(form).toBeDefined();
    expect(form?.hidden_parent_id).toBe(anchor?.id);
    expect((form?.content as RawSection).fields).toBeDefined();
  });

  it("splits the image into image + about + info", () => {
    const sections = parseSectionsFromJson(JSON.stringify(V1_EXPORT));
    expect(sections.filter((s) => s.type === "image")).toHaveLength(1);
    expect(sections.filter((s) => s.type === "info")).toHaveLength(1);
    // about: the anchor (primary) + the image's split-off text
    expect(sections.filter((s) => s.type === "about").length).toBeGreaterThanOrEqual(2);
  });

  it("re-indexes sort_order from 0 by emission order", () => {
    const sections = parseSectionsFromJson(JSON.stringify(V1_EXPORT));
    expect(sections.map((s) => s.sort_order)).toEqual(
      sections.map((_, i) => i),
    );
  });
});

describe("parseSectionsFromJson — v2 native round-trip", () => {
  it("re-imports an exported payload, preserving anchor↔child links", () => {
    // First import the v1 file to get a valid v2 Section[] (with UUIDs + links).
    const imported = parseSectionsFromJson(JSON.stringify(V1_EXPORT));
    const json = exportSectionsToJson(imported);

    const payload = JSON.parse(json) as SectionExportPayload;
    expect(payload.version).toBe(1);

    const reimported = parseSectionsFromJson(json);
    // Fresh ids again, but the linkage structure must survive the round-trip.
    const anchor = reimported.find((s) => s.navigation_mode === "page");
    const children = reimported.filter((s) => s.hidden_parent_id !== undefined);
    expect(children.length).toBe(imported.filter((s) => s.hidden_parent_id !== undefined).length);
    for (const child of children) expect(child.hidden_parent_id).toBe(anchor?.id);
  });

  it("throws a descriptive error for non-section JSON", () => {
    expect(() => parseSectionsFromJson("{}")).toThrow(/expected an array of sections/i);
    expect(() => parseSectionsFromJson("not json")).toThrow(/Invalid JSON/i);
    expect(() => parseSectionsFromJson(JSON.stringify({ sections: [] }))).toThrow(/No sections/i);
  });
});

describe("dedupeImportedSections — the section-import balloon guard", () => {
  it("skips imported sections whose content already exists on the page", () => {
    // Simulate re-importing an export of the same page: the file is re-parsed
    // (fresh ids) but the content matches what's already on the page.
    const existing = parseSectionsFromJson(JSON.stringify(V1_EXPORT));
    const reimported = parseSectionsFromJson(exportSectionsToJson(existing));

    const { accepted, skipped } = dedupeImportedSections(reimported, existing);
    expect(accepted).toHaveLength(0);
    expect(skipped).toBe(reimported.length);
  });

  it("accepts genuinely new sections and reports the skipped count", () => {
    const existing = parseSectionsFromJson(JSON.stringify(V1_EXPORT));
    const brandNew = parseSectionsFromJson(
      JSON.stringify({
        version: 1,
        sections: [
          { id: "n1", show: true, type: "about", label: "Fresh", layout: "card", content: { text: "<p>new</p>" } },
        ],
      }),
    );
    // Mix: the whole existing set (duplicates) + one new section.
    const imported = [...parseSectionsFromJson(exportSectionsToJson(existing)), ...brandNew];

    const { accepted, skipped } = dedupeImportedSections(imported, existing);
    expect(accepted).toHaveLength(1);
    expect(accepted[0]!.label).toBe("Fresh");
    expect(skipped).toBe(imported.length - 1);
  });

  it("de-duplicates by content, ignoring id and sort_order differences", () => {
    const [a] = parseSectionsFromJson(
      JSON.stringify({
        version: 1,
        sections: [
          { id: "x", show: true, type: "about", label: "Same", layout: "card", content: { text: "<p>same</p>" } },
        ],
      }),
    );
    const copy = { ...a!, id: "different-id", sort_order: 99 };
    expect(sectionContentKey(copy)).toBe(sectionContentKey(a!));

    const { accepted, skipped } = dedupeImportedSections([copy], [a!]);
    expect(accepted).toHaveLength(0);
    expect(skipped).toBe(1);
  });

  it("collapses duplicates WITHIN a single import batch", () => {
    const [a] = parseSectionsFromJson(
      JSON.stringify({
        version: 1,
        sections: [
          { id: "x", show: true, type: "about", label: "Dup", layout: "card", content: { text: "<p>dup</p>" } },
        ],
      }),
    );
    const batch = [a!, { ...a!, id: "y" }, { ...a!, id: "z" }];
    const { accepted, skipped } = dedupeImportedSections(batch, []);
    expect(accepted).toHaveLength(1);
    expect(skipped).toBe(2);
  });
});

describe("remapReferences", () => {
  it("rewrites references and drops dangling ones", () => {
    const raw: RawSection[] = [
      { id: 10, type: "about", hidden_parent_id: 99 }, // 99 doesn't exist → dropped
      { id: 20, type: "about", hidden_parent_id: 10 }, // → maps to 10's new id
    ];
    const out = remapReferences(raw);
    expect(out[0]!.id).toMatch(UUID_RE);
    expect(out[1]!.id).toMatch(UUID_RE);
    expect(out[0]!.hidden_parent_id).toBeUndefined();
    expect(out[1]!.hidden_parent_id).toBe(out[0]!.id);
  });
});
