/**
 * @file SectionRenderer.malformed.test.tsx
 * @description The defensive-path gate for the typed content readers (audit T4).
 *
 * `SectionRenderer` now reads `content` through readers whose KEY and DECLARED schema
 * type are checked at compile time (`src/lib/public/section-fields.ts`). That typing is
 * a compile-time claim about STORED data, and stored data can contradict it: an exported
 * customer site renders its page JSON raw (never Zod-parsed), and the editor path can
 * hand the renderer a known-type section whose content failed its content schema
 * (`parseSection`'s lenient recovery in `src/lib/supabase/queries.ts`).
 *
 * So for EVERY section type this drives the renderer with content in which every key the
 * type's schema declares holds a value of the wrong shape, and asserts:
 *   1. it renders without throwing (the reader's runtime `typeof` check is what saves it,
 *      not the type), and
 *   2. it does NOT fall through to `UnknownSectionFallback` — a section with bad content
 *      is still that section, only emptier.
 *
 * The key list comes from `sectionContentSchemaMap` itself, so a newly-declared content
 * field is covered here automatically.
 */
import { describe, it, expect, vi, beforeAll } from "vitest";
import { render, act } from "@testing-library/react";
import type { z } from "zod";
import { SectionRenderer } from "@/components/public/sections/SectionRenderer";
import { sectionContentSchemaMap } from "@/schemas/section-content";
import { sectionTypeSchema } from "@/schemas/section";
import type { Section, SectionType, Page, EffectiveColors, StyleSettings } from "@/types";

beforeAll(() => {
  if (!("IntersectionObserver" in globalThis)) {
    Object.defineProperty(globalThis, "IntersectionObserver", {
      writable: true,
      value: class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    });
  }
  if (!window.matchMedia) {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  }
});

const EFFECTIVE_COLORS = {
  primary: "#3b82f6",
  secondary: "#6366f1",
  accent: "#f59e0b",
  background: "#0f172a",
  text: "#f8fafc",
  heading: "#ffffff",
  secondaryText: "#94a3b8",
  border: "#334155",
  cardBg: "#1e293b",
  cardText: "#f8fafc",
  glow: "#3b82f6",
  buttonText: "#ffffff",
} as unknown as EffectiveColors;

const STYLE_SETTINGS = {
  animationStyle: "none",
  animationSpeed: "normal",
  sectionAnimationType: "none",
  cardBorderRadius: "md",
  cardShadowIntensity: "normal",
  gradientDirection: "to-br",
  buttonStyle: "solid",
  fontHeading: "Inter",
  fontBody: "Inter",
} as unknown as StyleSettings;

const PAGE = {
  id: "page-1",
  title: "Malformed",
  default_language: "en",
  enabled_languages: ["en"],
  sections: [],
} as unknown as Page;

/** Every key the section type's content schema declares. */
function declaredKeys(type: SectionType): string[] {
  const schema = sectionContentSchemaMap[type] as z.ZodObject<z.ZodRawShape>;
  return Object.keys(schema.shape);
}

/**
 * The hostile values. Each is wrong for EVERY declared field kind (string / number /
 * boolean / array / object), so one pass per value covers every reader on every key.
 * The last one is an array of junk items: it is what reaches the item normalizers in
 * `src/lib/public/section-items.ts` and `gallery.ts`.
 */
const HOSTILE: { label: string; value: unknown }[] = [
  { label: "null", value: null },
  { label: "a number", value: 42 },
  { label: "an object", value: { nested: true } },
  { label: "an array of junk items", value: [null, 42, "loose string", {}, [], { url: null }] },
];

function malformedContent(type: SectionType, value: unknown): Record<string, unknown> {
  return Object.fromEntries(declaredKeys(type).map((key) => [key, value]));
}

function makeSection(type: string, content: Record<string, unknown>): Section {
  return {
    id: `sec-${type}`,
    type,
    label: "Malformed section",
    show: true,
    sort_order: 0,
    layout: "card",
    navigation_mode: "menu",
    content,
  } as unknown as Section;
}

async function renderSection(section: Section) {
  let result!: ReturnType<typeof render>;
  await act(async () => {
    result = render(
      <SectionRenderer
        section={section}
        page={PAGE}
        effectiveColors={EFFECTIVE_COLORS}
        styleSettings={STYLE_SETTINGS}
      />,
    );
  });
  // Let the lazy section chunk resolve through Suspense.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  return result;
}

const ALL_TYPES = sectionTypeSchema.options as readonly SectionType[];

describe.each(HOSTILE)(
  "SectionRenderer — every declared content field holds $label",
  ({ value }) => {
    it.each([...ALL_TYPES])("renders a '%s' section without throwing", async (type) => {
      const { container } = await renderSection(makeSection(type, malformedContent(type, value)));
      // Rendered the real section, not the unknown-type escape hatch.
      expect(container.textContent).not.toContain("Unknown section type");
    });
  },
);

describe("SectionRenderer — content that is not an object at all", () => {
  it.each([...ALL_TYPES])("renders a '%s' section whose content is a string", async (type) => {
    const section = { ...makeSection(type, {}), content: "not-an-object" } as unknown as Section;
    const { container } = await renderSection(section);
    expect(container.textContent).not.toContain("Unknown section type");
  });
});

describe("SectionRenderer — genuinely unknown types still hit the fallback", () => {
  it("renders UnknownSectionFallback for a type no schema declares", async () => {
    const { container } = await renderSection(
      makeSection("definitely-not-a-section-type", { text: "hi" }),
    );
    expect(container.textContent).toContain("Unknown section type");
  });
});
