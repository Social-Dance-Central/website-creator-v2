/**
 * @file all-sections-page.ts
 * @description Kitchen-sink page fixture used by the SSG prerender-parity gate.
 *
 * Built from the single source of truth for section types (`sectionTypeSchema.options`),
 * so a NEWLY-added section type is automatically included — the prerender test will
 * then fail if that new type can't render server-side (i.e. can't be exported).
 *
 * `content: {}` is valid for every type: every per-type content schema is an
 * all-optional `.loose()` object (see src/schemas/section-content.ts), which is
 * exactly what the editor's `createNewSection` factory produces when a section is added.
 */
import { sectionTypeSchema } from "@/schemas/section";
import { DEFAULT_SECTION_LABELS } from "@/constants/defaults";
import { SECTION_TYPE_CONFIGS } from "@/constants/section-types";
import type { Page, Section, SectionType } from "@/types";

/** Every section type, from the schema enum — the authoritative list. */
export const ALL_SECTION_TYPES = sectionTypeSchema.options as readonly SectionType[];

/** Slug of the metadata-anchored child page in the kitchen-sink fixture. */
export const CHILD_PAGE_SLUG = "child";

/** Build a minimally-valid inline section of a given type (mirrors createNewSection). */
export function buildSection(
  type: SectionType,
  sortOrder: number,
  overrides: Partial<Section> = {},
): Section {
  return {
    id: `sec-${type}`,
    type,
    label: DEFAULT_SECTION_LABELS[type] ?? type,
    show: true,
    sort_order: sortOrder,
    layout: "card",
    content: {},
    ...overrides,
  } as Section;
}

/** A single-section page (used to isolate one type per test case). */
export function buildSingleSectionPage(type: SectionType): Page {
  return {
    id: "single",
    owner_id: "test-owner",
    title: "Single Section",
    default_language: "en",
    enabled_languages: ["en"],
    sections: [buildSection(type, 0)],
  } as Page;
}

/**
 * A page containing one inline section of EVERY type, plus one metadata-anchored
 * child page ("child") with a body section — so both the home renderer
 * (PublicLanding) and the sub-page renderer (SectionPagePreview) are exercised.
 */
export function buildKitchenSinkPage(): Page {
  const sections: Section[] = ALL_SECTION_TYPES.map((type, i) => buildSection(type, i));

  sections.push(
    buildSection("metadata", sections.length, {
      id: "sec-child-node",
      label: "Child Page",
      navigation_mode: "page",
      page_slug: CHILD_PAGE_SLUG,
    } as Partial<Section>),
    buildSection("about", sections.length + 1, {
      id: "sec-child-about",
      label: "Child About",
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: "sec-child-node",
    } as Partial<Section>),
  );

  return {
    id: "kitchen-sink",
    owner_id: "test-owner",
    title: "Kitchen Sink",
    tagline: "All section types",
    default_language: "en",
    enabled_languages: ["en"],
    sections,
  } as Page;
}

/**
 * The app-only types (`appModeOnly` in the registry: schedule, teams, session list,
 * page menu). They render nothing outside app mode, so the kitchen-sink home (a
 * regular site) drops them; {@link buildAppSubPage} covers them instead.
 */
export const APP_ONLY_SECTION_TYPES = SECTION_TYPE_CONFIGS
  .filter((s) => s.appModeOnly)
  .map((s) => s.value as SectionType);

/** Slug of the app-mode sub-page in {@link buildAppSubPage}. */
export const APP_PAGE_SLUG = "festival";

/**
 * An app-mode site (every plugin's stored switch on) with one page node whose
 * hidden children are one section of every app-only type — the only place those
 * types render, so the SSG gates prerender and hydrate them here.
 */
export function buildAppSubPage(): Page {
  const node = buildSection("metadata", 0, {
    id: "sec-app-node",
    label: "Festival",
    navigation_mode: "page",
    page_slug: APP_PAGE_SLUG,
  } as Partial<Section>);
  const children = APP_ONLY_SECTION_TYPES.map((type, i) =>
    buildSection(type, i + 1, {
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: node.id,
    } as Partial<Section>));
  return {
    id: "app-kitchen-sink",
    owner_id: "test-owner",
    title: "App Kitchen Sink",
    default_language: "en",
    enabled_languages: ["en"],
    app_mode: true,
    app_teams: true,
    app_my_schedule: true,
    sections: [node, ...children],
  } as Page;
}
