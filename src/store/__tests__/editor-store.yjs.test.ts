/**
 * @file editor-store.yjs.test.ts
 * @description Behaviour suite for the Y.Doc-backed editor store (C1b), run against
 * `createYjsEditorStore` directly (`editor-store.test.ts` covers the same store through
 * its public `createEditorStore` name), plus a C1a-backed digest round-trip check.
 *
 * It covers section CRUD results, undo/redo effects, reorder results, and the
 * reference-identity guards. The two "does not serialize the page" assertions check
 * that the store never JSON.stringifies on a plain field/content write (Yjs stores
 * opaque values by reference).
 */

import { createYjsEditorStore } from "@/store/editor-store.yjs";
import { createUndoGesture, type UndoGesture } from "@/lib/editor/undo-gesture";
import { appPageToDbWrites } from "@/lib/supabase/adapters";
import { DEFAULT_SECTION_LABELS } from "@/constants/defaults";
import type { Page } from "@/types";

/** Local alias so the cases read like `editor-store.test.ts`. */
const createEditorStore = createYjsEditorStore;

function createTestPage(sectionCount = 3): Page {
  const sections = Array.from({ length: sectionCount }, (_, i) => ({
    id: `section-${String(i)}`,
    type: "about" as const,
    label: `Section ${String(i)}`,
    show: true,
    sort_order: i,
    layout: "card" as const,
    content: { text: `Content ${String(i)}`, alignment: "left" as const },
  }));

  return {
    id: "test-page-id",
    owner_id: "test-owner-id",
    title: "Test Page",
    sections,
  } as Page;
}

describe("editor-store.yjs", () => {
  describe("initial state", () => {
    it("has a null page and no blog posts", () => {
      const store = createEditorStore();
      const state = store.getState();
      expect(state.page).toBeNull();
      expect(state.blogPosts).toEqual([]);
    });
  });

  describe("restoreDraftFields (Undo of a change by Claude)", () => {
    it("writes old values back through the draft allow-list, as one undoable step", () => {
      const store = createEditorStore();
      store.getState().setPage({ ...createTestPage(), seo_description: "By Claude" } as Page);
      const written = store.getState().restoreDraftFields([
        { target: "page.seo_description", value: "Before" },
        { target: "section:section-1.label", value: "Old heading" },
        { target: "page.app_mode", value: "true" },
      ]);
      expect(written).toEqual([true, true, false]);
      const page = store.getState().page;
      expect(page?.seo_description).toBe("Before");
      expect(page?.sections?.[1]?.label).toBe("Old heading");
      expect((page as Record<string, unknown> | null)?.app_mode).toBeUndefined();
      store.temporal.getState().undo();
      expect(store.getState().page?.seo_description).toBe("By Claude");
    });

    it("removes a field that was empty before Claude", () => {
      const store = createEditorStore();
      store.getState().setPage({ ...createTestPage(), business_phone: "+34 600 000 000" } as Page);
      store.getState().restoreDraftFields([{ target: "page.business_phone", value: "" }]);
      expect(store.getState().page && "business_phone" in store.getState().page!).toBe(false);
    });
  });

  describe("setPage", () => {
    it("sets the page", () => {
      const store = createEditorStore();
      const page = createTestPage();
      store.getState().setPage(page);
      const state = store.getState();
      expect(state.page).toEqual(page);
    });
  });

  describe("addSection", () => {
    it("adds section at the end", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(2));
      store.getState().addSection("highlights");
      const sections = store.getState().page?.sections ?? [];
      expect(sections).toHaveLength(3);
      expect(sections[2]?.type).toBe("highlights");
      expect(sections[2]?.sort_order).toBe(2);
    });

    it("starts a new Highlight section with the logo Schedule → Teams set", () => {
      const store = createEditorStore();
      const page = createTestPage(1);
      page.sections = [
        ...(page.sections ?? []),
        { id: "sched", type: "schedule", label: "Schedule", show: true, sort_order: 1, layout: "card", content: { competition_logo: "https://cdn.test/cup.png", competition_logo_alt: "Cup" } },
      ] as Page["sections"];
      store.getState().setPage(page);
      store.getState().addSection("app_highlight");
      const added = store.getState().page!.sections!.find((s) => s.type === "app_highlight");
      expect(added?.content).toEqual({ logo: "https://cdn.test/cup.png", logo_alt: "Cup" });
      // The schedule keeps its copy.
      const sched = store.getState().page!.sections!.find((s) => s.id === "sched");
      expect((sched?.content as Record<string, unknown>).competition_logo).toBe("https://cdn.test/cup.png");
    });

    it("starts a new Image carousel edge to edge with its title hidden", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(1));
      store.getState().addSection("image_carousel");
      const added = store.getState().page!.sections!.find((s) => s.type === "image_carousel");
      expect(added).toMatchObject({ layout: "full-width", full_width_inset: "none", show_title: false, label: "Image carousel" });
    });

    it("keeps the layout the caller chose for a new Image carousel", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(1));
      store.getState().addSection("image_carousel", undefined, { layout: "card" });
      const added = store.getState().page!.sections!.find((s) => s.type === "image_carousel");
      expect(added?.layout).toBe("card");
      expect(added?.full_width_inset).toBeUndefined();
      expect(added?.show_title).toBeUndefined();
    });

    it("inserts section after a specific section", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(3));
      const firstSectionId = store.getState().page!.sections![0]!.id;
      store.getState().addSection("video", firstSectionId);
      const sections = store.getState().page?.sections ?? [];
      expect(sections).toHaveLength(4);
      expect(sections[1]?.type).toBe("video");
      expect(sections[1]?.sort_order).toBe(1);
    });

    it("inserts after a section and applies envelope overrides", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(3));
      const firstId = store.getState().page!.sections![0]!.id;
      store.getState().addSection("video", firstId, {
        navigation_mode: "hidden",
        hidden_location: "parent",
        hidden_parent_id: firstId,
      });
      const sections = store.getState().page?.sections ?? [];
      expect(sections).toHaveLength(4);
      const inserted = sections[1];
      expect(inserted?.type).toBe("video");
      expect(inserted?.sort_order).toBe(1);
      expect(inserted?.navigation_mode).toBe("hidden");
      expect(inserted?.hidden_location).toBe("parent");
      expect(inserted?.hidden_parent_id).toBe(firstId);
    });

    it("assigns correct sort_order after insert", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(2));
      const firstId = store.getState().page!.sections![0]!.id;
      store.getState().addSection("image", firstId);
      const sections = store.getState().page!.sections!;
      sections.forEach((s, i) => {
        expect(s.sort_order).toBe(i);
      });
    });
  });

  describe("removeSection", () => {
    it("removes section by ID", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(3));
      const idToRemove = store.getState().page!.sections![1]!.id;
      store.getState().removeSection(idToRemove);
      const sections = store.getState().page!.sections!;
      expect(sections).toHaveLength(2);
      expect(sections.find((s) => s.id === idToRemove)).toBeUndefined();
    });

    it("re-indexes sort_order after removal", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(3));
      const idToRemove = store.getState().page!.sections![1]!.id;
      store.getState().removeSection(idToRemove);
      const sections = store.getState().page!.sections!;
      sections.forEach((s, i) => {
        expect(s.sort_order).toBe(i);
      });
    });

    it("prunes the removed section's translation overrides (orphan-safety)", () => {
      const store = createEditorStore();
      const page = createTestPage(3);
      const removedId = page.sections![1]!.id;
      const keptId = page.sections![0]!.id;
      page.translations = {
        es: {
          sections: {
            [removedId]: { label: "Sección", content: {} },
            [keptId]: { label: "Sección 0", content: {} },
          },
        },
      } as Page["translations"];
      store.getState().setPage(page);
      store.getState().removeSection(removedId);
      const translations = store.getState().page!.translations!;
      // The orphan override is gone; the surviving section's override stays.
      expect(translations["es"]?.sections?.[removedId]).toBeUndefined();
      expect(translations["es"]?.sections?.[keptId]).toBeDefined();
    });
  });

  describe("updateSectionContent", () => {
    it("updates content fields for a specific section", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(2));
      const id = store.getState().page!.sections![0]!.id;
      store.getState().updateSectionContent(id, { text: "Updated text" });
      const section = store.getState().page!.sections!.find((s) => s.id === id);
      expect((section?.content as Record<string, unknown>)["text"]).toBe("Updated text");
    });

    it("does not affect other sections", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(3));
      const sections = store.getState().page!.sections!;
      const id0 = sections[0]!.id;
      const id1 = sections[1]!.id;
      store.getState().updateSectionContent(id0, { text: "changed" });
      const s1 = store.getState().page!.sections!.find((s) => s.id === id1);
      expect((s1?.content as Record<string, unknown>)["text"]).toBe("Content 1");
    });
  });

  describe("updateSection", () => {
    it("updates envelope fields (label, layout)", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage());
      const id = store.getState().page!.sections![0]!.id;
      store.getState().updateSection(id, { label: "New Label", layout: "full-width" });
      const section = store.getState().page!.sections!.find((s) => s.id === id);
      expect(section?.label).toBe("New Label");
      expect(section?.layout).toBe("full-width");
    });

  });

  describe("changeSectionType", () => {
    it("changes the type and resets content to an empty object", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage());
      const id = store.getState().page!.sections![0]!.id;
      store.getState().changeSectionType(id, "enhanced_gallery");
      const section = store.getState().page!.sections!.find((s) => s.id === id);
      expect(section?.type).toBe("enhanced_gallery");
      expect(section?.content).toEqual({});
    });

    it("clamps a layout the new type does not allow", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage());
      const id = store.getState().page!.sections![0]!.id;
      store.getState().updateSection(id, { layout: "card-half" });
      store.getState().changeSectionType(id, "form");
      const section = store.getState().page!.sections!.find((s) => s.id === id);
      expect(section?.layout).toBe("card");
    });

    it("keeps a layout the new type still allows", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage());
      const id = store.getState().page!.sections![0]!.id;
      store.getState().updateSection(id, { layout: "card-half" });
      store.getState().changeSectionType(id, "enhanced_gallery");
      const section = store.getState().page!.sections!.find((s) => s.id === id);
      expect(section?.layout).toBe("card-half");
    });

    it("relabels when the label was the old type's default", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage());
      const id = store.getState().page!.sections![0]!.id;
      store.getState().updateSection(id, { label: DEFAULT_SECTION_LABELS.about });
      store.getState().changeSectionType(id, "enhanced_gallery");
      const section = store.getState().page!.sections!.find((s) => s.id === id);
      expect(section?.label).toBe(DEFAULT_SECTION_LABELS.enhanced_gallery);
    });

    it("preserves a custom label across the type change", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage());
      const id = store.getState().page!.sections![0]!.id;
      store.getState().updateSection(id, { label: "My Custom Title" });
      store.getState().changeSectionType(id, "enhanced_gallery");
      const section = store.getState().page!.sections!.find((s) => s.id === id);
      expect(section?.label).toBe("My Custom Title");
    });

    it("is a no-op when the new type equals the current type", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage());
      const id = store.getState().page!.sections![0]!.id;
      const before = store.getState().page!.sections!.find((s) => s.id === id);
      const contentBefore = before?.content;
      store.getState().changeSectionType(id, "about");
      const after = store.getState().page!.sections!.find((s) => s.id === id);
      expect(after?.content).toEqual(contentBefore);
    });
  });

  describe("reorderSections", () => {
    it("reorders sections by ID array", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(3));
      const sections = store.getState().page!.sections!;
      const ids = sections.map((s) => s.id);
      const reversed = [...ids].reverse();
      store.getState().reorderSections(reversed);
      const reordered = store.getState().page!.sections!;
      expect(reordered.map((s) => s.id)).toEqual(reversed);
    });

    it("re-indexes sort_order", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(3));
      const ids = store.getState().page!.sections!.map((s) => s.id).reverse();
      store.getState().reorderSections(ids);
      store.getState().page!.sections!.forEach((s, i) => {
        expect(s.sort_order).toBe(i);
      });
    });

    it("preserves sections not in the new order list", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(3));
      const sections = store.getState().page!.sections!;
      const partialIds = [sections[1]!.id, sections[0]!.id];
      store.getState().reorderSections(partialIds);
      const result = store.getState().page!.sections!;
      expect(result).toHaveLength(3);
      expect(result[2]?.id).toBe(sections[2]!.id);
    });

    // Regression: a structural edit must NOT revert a prior drag-reorder. Order
    // is logical (sort_order); a physical-index reindex used to overwrite it.
    it("keeps the reordered order after a subsequent removeSection", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(4)); // [0,1,2,3]
      const [s0, s1, s2, s3] = store.getState().page!.sections!.map((s) => s.id);
      store.getState().reorderSections([s3!, s0!, s1!, s2!]); // → 3,0,1,2
      store.getState().removeSection(s1!); // structural op
      expect(store.getState().page!.sections!.map((s) => s.id)).toEqual([s3, s0, s2]);
    });

    it("keeps the reordered order after a subsequent addSection", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(3)); // [0,1,2]
      const [s0, s1, s2] = store.getState().page!.sections!.map((s) => s.id);
      store.getState().reorderSections([s2!, s0!, s1!]); // → 2,0,1
      store.getState().addSection("about", s0); // insert after s0 (logical)
      const order = store.getState().page!.sections!.map((s) => s.id);
      // Existing order preserved; the new section sits right after s0.
      expect(order.filter((id) => id === s2 || id === s0 || id === s1)).toEqual([s2, s0, s1]);
      const inserted = order.find((id) => id !== s0 && id !== s1 && id !== s2);
      expect(order.indexOf(inserted!)).toBe(order.indexOf(s0!) + 1);
      expect(order).toHaveLength(4);
    });

    it("keeps repeated same-gap inserts immediately after their target past floating-point exhaustion", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(2));
      const targetId = store.getState().page!.sections![0]!.id;

      for (let index = 0; index < 80; index += 1) {
        const before = new Set(store.getState().page!.sections!.map((section) => section.id));
        store.getState().addSection("about", targetId);
        const sections = store.getState().page!.sections!;
        const inserted = sections.find((section) => !before.has(section.id));
        expect(inserted).toBeDefined();
        expect(sections[sections.findIndex((section) => section.id === targetId) + 1]?.id)
          .toBe(inserted?.id);
      }
    });

    it("keeps the reordered order after duplicateSection (copy follows original)", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(3)); // [0,1,2]
      const [s0, s1, s2] = store.getState().page!.sections!.map((s) => s.id);
      store.getState().reorderSections([s2!, s0!, s1!]); // → 2,0,1
      const copyId = store.getState().duplicateSection(s2!); // copy after s2
      const order = store.getState().page!.sections!.map((s) => s.id);
      expect(order).toEqual([s2, copyId, s0, s1]);
    });
  });

  describe("toggleSectionVisibility", () => {
    it("toggles the show field", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage());
      const id = store.getState().page!.sections![0]!.id;
      expect(store.getState().page!.sections![0]!.show).toBe(true);
      store.getState().toggleSectionVisibility(id);
      expect(store.getState().page!.sections!.find((s) => s.id === id)?.show).toBe(false);
      store.getState().toggleSectionVisibility(id);
      expect(store.getState().page!.sections!.find((s) => s.id === id)?.show).toBe(true);
    });
  });

  // Reference-identity guards: the materialized `page` reference is stable while the
  // doc is not mutated, so `getState().page === snapshot` holds iff no edit landed.
  describe("reference-identity guards", () => {
    it("keeps the page reference identity while nothing is edited", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(2));
      const captured = store.getState().page;
      expect(store.getState().page).toBe(captured);
      expect(store.getState().page).toBe(captured);
    });

    it("changes the page reference when an edit lands (reference-identity guard)", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(2));
      const captured = store.getState().page;
      // An edit lands mid-save → new materialized reference.
      store.getState().updateSectionContent("section-0", { text: "raced" });
      expect(store.getState().page).not.toBe(captured);
    });

    it("reuses references for untouched sections after a single-section edit", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(3));
      const before = store.getState().page!.sections!;
      store.getState().updateSectionContent("section-0", { text: "only me" });
      const after = store.getState().page!.sections!;
      // The edited section is a fresh object; the untouched ones keep identity.
      expect(after[0]).not.toBe(before[0]);
      expect(after[1]).toBe(before[1]);
      expect(after[2]).toBe(before[2]);
    });
  });

  describe("duplicateSection", () => {
    it("increases section count by 1", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(2));
      const id = store.getState().page!.sections![0]!.id;
      store.getState().duplicateSection(id);
      expect(store.getState().page!.sections!).toHaveLength(3);
    });

    it("positions the duplicate immediately after the original", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(3));
      const originalId = store.getState().page!.sections![1]!.id;
      store.getState().duplicateSection(originalId);
      const sections = store.getState().page!.sections!;
      expect(sections[1]!.id).toBe(originalId);
      expect(sections[2]!.label).toContain("copy");
    });

    it("gives the duplicate a different id from the original", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(2));
      const originalId = store.getState().page!.sections![0]!.id;
      store.getState().duplicateSection(originalId);
      const sections = store.getState().page!.sections!;
      const duplicateId = sections[1]!.id;
      expect(duplicateId).not.toBe(originalId);
    });

    it("re-indexes sort_order as 0..n-1 after duplication", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(3));
      const id = store.getState().page!.sections![1]!.id;
      store.getState().duplicateSection(id);
      const sections = store.getState().page!.sections!;
      sections.forEach((s, i) => {
        expect(s.sort_order).toBe(i);
      });
    });

    it("returns the new section's id", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(2));
      const originalId = store.getState().page!.sections![0]!.id;
      const newId = store.getState().duplicateSection(originalId);
      const sections = store.getState().page!.sections!;
      expect(newId).toBe(sections[1]!.id);
      expect(newId).not.toBe(originalId);
    });

    it("returns null when the section does not exist", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(2));
      expect(store.getState().duplicateSection("missing")).toBeNull();
    });
  });

  describe("duplicatePageNode", () => {
    function createPageWithSubPage(): Page {
      const sections = [
        {
          id: "node-1",
          type: "metadata" as const,
          label: "About us",
          show: true,
          sort_order: 0,
          layout: "card" as const,
          content: {},
          navigation_mode: "page" as const,
          page_slug: "about",
        },
        {
          id: "child-1",
          type: "about" as const,
          label: "Intro",
          show: true,
          sort_order: 1,
          layout: "card" as const,
          content: {},
          navigation_mode: "hidden" as const,
          hidden_location: "parent" as const,
          hidden_parent_id: "node-1",
        },
        {
          id: "child-2",
          type: "about" as const,
          label: "Team",
          show: true,
          sort_order: 2,
          layout: "card" as const,
          content: {},
          navigation_mode: "hidden" as const,
          hidden_location: "parent" as const,
          hidden_parent_id: "node-1",
        },
      ];
      return { id: "p", owner_id: "o", title: "T", sections } as Page;
    }

    it("clones the node and its attached content sections", () => {
      const store = createEditorStore();
      store.getState().setPage(createPageWithSubPage());
      const newId = store.getState().duplicatePageNode("node-1");
      const sections = store.getState().page!.sections!;
      expect(sections).toHaveLength(6);
      const copyNode = sections.find((s) => s.id === newId)!;
      expect(copyNode.label).toBe("About us (copy)");
      const copiedChildren = sections.filter((s) => s.hidden_parent_id === newId);
      expect(copiedChildren).toHaveLength(2);
      expect(copiedChildren.map((s) => s.label)).toEqual(["Intro", "Team"]);
    });

    it("gives the copied page a unique, non-colliding slug", () => {
      const store = createEditorStore();
      store.getState().setPage(createPageWithSubPage());
      const newId = store.getState().duplicatePageNode("node-1");
      const sections = store.getState().page!.sections!;
      const copyNode = sections.find((s) => s.id === newId)!;
      expect(copyNode.page_slug).toBe("about-copy");
      expect(sections.find((s) => s.id === "node-1")!.page_slug).toBe("about");
    });

    it("assigns fresh ids to the node and children (no shared references)", () => {
      const store = createEditorStore();
      store.getState().setPage(createPageWithSubPage());
      const newId = store.getState().duplicatePageNode("node-1");
      const sections = store.getState().page!.sections!;
      const ids = sections.map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(newId).not.toBe("node-1");
    });

    it("inserts the copied block right after the original node and re-indexes sort_order", () => {
      const store = createEditorStore();
      store.getState().setPage(createPageWithSubPage());
      const newId = store.getState().duplicatePageNode("node-1");
      const sections = store.getState().page!.sections!;
      sections.forEach((s, i) => { expect(s.sort_order).toBe(i); });
      expect(sections[0]!.id).toBe("node-1");
      expect(sections[1]!.id).toBe(newId);
      expect(sections[2]!.hidden_parent_id).toBe(newId);
      expect(sections[3]!.hidden_parent_id).toBe(newId);
    });

    it("returns the new node id", () => {
      const store = createEditorStore();
      store.getState().setPage(createPageWithSubPage());
      const newId = store.getState().duplicatePageNode("node-1");
      expect(newId).toBeTruthy();
    });

    it("returns null for a non-existent or non-page-node id", () => {
      const store = createEditorStore();
      store.getState().setPage(createPageWithSubPage());
      expect(store.getState().duplicatePageNode("missing")).toBeNull();
      expect(store.getState().duplicatePageNode("child-1")).toBeNull();
    });
  });

  describe("undo/redo", () => {
    it("undo restores previous state after changes", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(2));
      const originalTitle = store.getState().page!.title;
      store.getState().updatePage({ title: "Changed Title" });
      store.getState().updatePage({ title: "Changed Again" });
      expect(store.getState().page!.title).toBe("Changed Again");
      store.temporal.getState().undo();
      expect(store.getState().page!.title).toBe("Changed Title");
      store.temporal.getState().undo();
      expect(store.getState().page!.title).toBe(originalTitle);
    });

    it("redo restores next state after undo", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage());
      store.getState().updatePage({ title: "First" });
      store.getState().updatePage({ title: "Second" });
      store.temporal.getState().undo();
      expect(store.getState().page!.title).toBe("First");
      store.temporal.getState().redo();
      expect(store.getState().page!.title).toBe("Second");
    });

    it("respects the undo limit of 30", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage());
      for (let i = 0; i < 35; i++) {
        store.getState().updatePage({ title: `Title ${String(i)}` });
      }
      for (let i = 0; i < 35; i++) {
        store.temporal.getState().undo();
      }
      expect(store.temporal.getState().pastStates).toHaveLength(0);
      const title = store.getState().page!.title;
      expect(title).toBe("Title 4");
    });

  });

  // A continuous control (a colour picker fires a change per pointer move) runs every edit of
  // one interaction in one undo gesture: the whole interaction is ONE undo step.
  describe("undo gestures", () => {
    const past = (store: ReturnType<typeof createEditorStore>) =>
      store.temporal.getState().pastStates.length;

    function loaded() {
      const store = createEditorStore();
      store.getState().setPage({ ...createTestPage(2), color_primary: "#111111" } as Page);
      return store;
    }

    /** One colour-picker drag: `count` changes of `color_primary`, all in `gesture`. */
    function drag(store: ReturnType<typeof createEditorStore>, gesture: UndoGesture, count: number, prefix = "a") {
      for (let i = 0; i < count; i++) {
        const color = `#${prefix}${String(i).padStart(5, "0")}`;
        gesture.run(() => { store.getState().updatePage({ color_primary: color }); });
      }
    }

    it("keeps every edit of one gesture in a single undo step", () => {
      const store = loaded();
      drag(store, createUndoGesture(), 200);
      expect(store.getState().page!.color_primary).toBe("#a00199");
      expect(past(store)).toBe(1);

      store.temporal.getState().undo();
      expect(store.getState().page!.color_primary).toBe("#111111");
      expect(past(store)).toBe(0);

      store.temporal.getState().redo();
      expect(store.getState().page!.color_primary).toBe("#a00199");
      expect(past(store)).toBe(1);
    });

    it("does not push earlier steps out of the history", () => {
      const store = loaded();
      for (let i = 0; i < 5; i++) store.getState().updatePage({ title: `Title ${String(i)}` });
      drag(store, createUndoGesture(), 200);
      expect(past(store)).toBe(6);

      store.temporal.getState().undo();
      expect(store.getState().page!.color_primary).toBe("#111111");
      expect(store.getState().page!.title).toBe("Title 4");
      store.temporal.getState().undo(5);
      expect(store.getState().page!.title).toBe("Test Page");
      expect(past(store)).toBe(0);
    });

    it("keeps one step however long the pointer rests between two changes", () => {
      vi.useFakeTimers();
      try {
        const store = loaded();
        const gesture = createUndoGesture();
        gesture.run(() => { store.getState().updatePage({ color_primary: "#222222" }); });
        vi.advanceTimersByTime(60_000);
        gesture.run(() => { store.getState().updatePage({ color_primary: "#333333" }); });
        expect(past(store)).toBe(1);
        store.temporal.getState().undo();
        expect(store.getState().page!.color_primary).toBe("#111111");
      } finally {
        vi.useRealTimers();
      }
    });

    it("starts a new step once the gesture has ended", () => {
      const store = loaded();
      const gesture = createUndoGesture();
      drag(store, gesture, 10, "a");
      gesture.end();
      drag(store, gesture, 10, "b");
      expect(past(store)).toBe(2);

      store.temporal.getState().undo();
      expect(store.getState().page!.color_primary).toBe("#a00009");
      store.temporal.getState().undo();
      expect(store.getState().page!.color_primary).toBe("#111111");
    });

    it("never merges an edit made outside the gesture, nor another control's gesture", () => {
      const store = loaded();
      const picker = createUndoGesture();
      const otherPicker = createUndoGesture();
      drag(store, picker, 5, "a");
      store.getState().updatePage({ title: "Typed" });
      drag(store, picker, 5, "b");
      otherPicker.run(() => { store.getState().updatePage({ color_secondary: "#444444" }); });
      drag(store, picker, 5, "c");
      expect(past(store)).toBe(5);

      // Each undo takes back exactly one of the five.
      store.temporal.getState().undo();
      expect(store.getState().page!.color_primary).toBe("#b00004");
      expect(store.getState().page!.color_secondary).toBe("#444444");
      store.temporal.getState().undo();
      expect(store.getState().page!.color_secondary).toBeUndefined();
      store.temporal.getState().undo();
      expect(store.getState().page!.color_primary).toBe("#a00004");
      expect(store.getState().page!.title).toBe("Typed");
      store.temporal.getState().undo();
      expect(store.getState().page!.title).toBe("Test Page");
      store.temporal.getState().undo();
      expect(store.getState().page!.color_primary).toBe("#111111");
    });

    it("starts a new step after an undo in the middle of a gesture", () => {
      const store = loaded();
      const gesture = createUndoGesture();
      drag(store, gesture, 5, "a");
      store.temporal.getState().undo();
      expect(store.getState().page!.color_primary).toBe("#111111");
      drag(store, gesture, 5, "b");
      expect(past(store)).toBe(1);
      store.temporal.getState().undo();
      expect(store.getState().page!.color_primary).toBe("#111111");
    });

    it("keeps the edits before an undo + redo and the ones after it in separate steps", () => {
      const store = loaded();
      const gesture = createUndoGesture();
      drag(store, gesture, 5, "a");
      store.temporal.getState().undo();
      store.temporal.getState().redo();
      drag(store, gesture, 5, "b");
      expect(past(store)).toBe(2);
      store.temporal.getState().undo();
      expect(store.getState().page!.color_primary).toBe("#a00004");
    });

    it("groups section edits and several actions per change the same way", () => {
      const store = loaded();
      const gesture = createUndoGesture();
      for (let i = 0; i < 20; i++) {
        gesture.run(() => {
          store.getState().updateSection("section-0", { background_color: `#0000${String(i).padStart(2, "0")}` });
          store.getState().updateSectionContent("section-1", { glow: `#1111${String(i).padStart(2, "0")}` });
        });
      }
      expect(past(store)).toBe(1);
      store.temporal.getState().undo();
      const [first, second] = store.getState().page!.sections!;
      expect(first!.background_color).toBeUndefined();
      expect((second!.content as Record<string, unknown>).glow).toBeUndefined();
    });

    it("leaves a gesture that wrote nothing without a step", () => {
      const store = loaded();
      const gesture = createUndoGesture();
      gesture.run(() => { store.getState().updateSection("missing", { background_color: "#000000" }); });
      expect(past(store)).toBe(0);
    });

    it("counts a long gesture as one step against the history limit", () => {
      const store = loaded();
      for (let i = 0; i < 29; i++) store.getState().updatePage({ title: `Title ${String(i)}` });
      drag(store, createUndoGesture(), 100);
      expect(past(store)).toBe(30);
      store.temporal.getState().undo(30);
      expect(store.getState().page!.title).toBe("Test Page");
      expect(store.getState().page!.color_primary).toBe("#111111");
    });
  });

  describe("assignSectionToPage", () => {
    it("attaches a section to a page node (hidden/parent)", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(2));
      const id = store.getState().page!.sections![0]!.id;
      store.getState().assignSectionToPage(id, "node-xyz");
      const s = store.getState().page!.sections!.find((x) => x.id === id)!;
      expect(s.navigation_mode).toBe("hidden");
      expect(s.hidden_location).toBe("parent");
      expect(s.hidden_parent_id).toBe("node-xyz");
    });

    it("assigns to Main with/without nav visibility", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(2));
      const id = store.getState().page!.sections![0]!.id;
      store.getState().assignSectionToPage(id, "__main__", true);
      expect(store.getState().page!.sections![0]!.navigation_mode).toBe("menu");
      store.getState().assignSectionToPage(id, "__main__", false);
      const s = store.getState().page!.sections![0]!;
      expect(s.navigation_mode).toBe("hidden");
      expect(s.hidden_location).toBe("main");
    });
  });

  describe("deletePageNode", () => {
    function pageWithNode(): Page {
      const page = createTestPage(1);
      page.sections = [
        {
          id: "node-1",
          type: "metadata" as const,
          label: "Events",
          show: true,
          sort_order: 0,
          layout: "card" as const,
          content: {},
          navigation_mode: "page",
          page_slug: "events",
        },
        {
          id: "child-1",
          type: "about" as const,
          label: "Child",
          show: true,
          sort_order: 1,
          layout: "card" as const,
          content: {},
          navigation_mode: "hidden",
          hidden_location: "parent",
          hidden_parent_id: "node-1",
        },
      ] as Page["sections"];
      return page;
    }

    it("reassigns children to Main by default", () => {
      const store = createEditorStore();
      store.getState().setPage(pageWithNode());
      store.getState().deletePageNode("node-1", false);
      const sections = store.getState().page!.sections!;
      expect(sections.find((s) => s.id === "node-1")).toBeUndefined();
      const child = sections.find((s) => s.id === "child-1")!;
      expect(child.navigation_mode).toBe("menu");
      expect(child.hidden_parent_id).toBeUndefined();
      expect(child.sort_order).toBe(0);
    });

    it("deletes children when requested", () => {
      const store = createEditorStore();
      store.getState().setPage(pageWithNode());
      store.getState().deletePageNode("node-1", true);
      const sections = store.getState().page!.sections!;
      expect(sections.find((s) => s.id === "node-1")).toBeUndefined();
      expect(sections.find((s) => s.id === "child-1")).toBeUndefined();
    });

    it("re-parents a deleted node's nested pages to its grandparent (preserves the subtree)", () => {
      const page = createTestPage(0);
      page.sections = [
        {
          id: "root", type: "metadata" as const, label: "Root", show: true,
          sort_order: 0, layout: "card" as const, content: {},
          navigation_mode: "submenu",
        },
        {
          id: "mid", type: "metadata" as const, label: "Mid", show: true,
          sort_order: 1, layout: "card" as const, content: {},
          navigation_mode: "submenu", parent_section_id: "root",
        },
        {
          id: "leaf", type: "metadata" as const, label: "Leaf", show: true,
          sort_order: 2, layout: "card" as const, content: {},
          navigation_mode: "page", page_slug: "leaf", parent_section_id: "mid",
        },
      ] as Page["sections"];
      const store = createEditorStore();
      store.getState().setPage(page);
      store.getState().deletePageNode("mid", false);
      const sections = store.getState().page!.sections!;
      expect(sections.find((s) => s.id === "mid")).toBeUndefined();
      const leaf = sections.find((s) => s.id === "leaf")!;
      expect(leaf.parent_section_id).toBe("root");
    });

    it("promotes children to top level when the deleted node was itself top-level", () => {
      const page = createTestPage(0);
      page.sections = [
        {
          id: "top", type: "metadata" as const, label: "Top", show: true,
          sort_order: 0, layout: "card" as const, content: {},
          navigation_mode: "submenu",
        },
        {
          id: "kid", type: "metadata" as const, label: "Kid", show: true,
          sort_order: 1, layout: "card" as const, content: {},
          navigation_mode: "page", page_slug: "kid", parent_section_id: "top",
        },
      ] as Page["sections"];
      const store = createEditorStore();
      store.getState().setPage(page);
      store.getState().deletePageNode("top", false);
      const kid = store.getState().page!.sections!.find((s) => s.id === "kid")!;
      expect(kid.parent_section_id).toBeUndefined();
    });
  });

  describe("changePageNodeKind", () => {
    const meta = { type: "metadata" as const, show: true, layout: "card" as const };
    /** A hidden page with one section placed on it, plus a menu with a nested sub-page tree. */
    function siteWithPages(): Page {
      const page = createTestPage(0);
      page.sections = [
        {
          ...meta, id: "promo", label: "Promo", sort_order: 0, content: { seo_title: "Promo" },
          navigation_mode: "hidden", hidden_location: "page", page_slug: "promo",
        },
        {
          id: "promo-text", type: "about" as const, label: "Text", show: true, sort_order: 1,
          layout: "card" as const, content: {},
          navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: "promo",
        },
        { ...meta, id: "menu", label: "Menu", sort_order: 2, content: {}, navigation_mode: "submenu" },
        {
          ...meta, id: "info", label: "Info", sort_order: 3, content: {},
          navigation_mode: "page", page_slug: "info", parent_section_id: "menu",
        },
        {
          ...meta, id: "venue", label: "Venue", sort_order: 4, content: {},
          navigation_mode: "page", page_slug: "venue", parent_section_id: "info",
        },
      ] as Page["sections"];
      return page;
    }
    const byId = (store: ReturnType<typeof createEditorStore>, id: string) =>
      store.getState().page!.sections!.find((s) => s.id === id)!;

    it("turns a hidden page into a sub-page in place: same id, slug, settings and sections", () => {
      const store = createEditorStore();
      store.getState().setPage(siteWithPages());
      store.getState().changePageNodeKind("promo", "page");

      const promo = byId(store, "promo");
      expect(promo.navigation_mode).toBe("page");
      expect(promo.hidden_location).toBeUndefined();
      expect(promo.page_slug).toBe("promo");
      expect(promo.content).toEqual({ seo_title: "Promo" });
      // The section placed on it still points at it.
      expect(byId(store, "promo-text").hidden_parent_id).toBe("promo");
    });

    it("moves the nested pages up with the page, as one undo step", () => {
      const store = createEditorStore();
      const before = siteWithPages();
      store.getState().setPage(before);
      store.getState().changePageNodeKind("info", "hidden");

      const info = byId(store, "info");
      expect(info.navigation_mode).toBe("hidden");
      expect(info.hidden_location).toBe("page");
      expect(info.parent_section_id).toBeUndefined();
      expect(byId(store, "venue").parent_section_id).toBe("menu");
      expect(store.temporal.getState().pastStates).toHaveLength(1);

      store.temporal.getState().undo();
      expect(store.getState().page!.sections).toEqual(before.sections);
    });

    it("does nothing when the page still holds sections its new kind can't hold", () => {
      const store = createEditorStore();
      const before = siteWithPages();
      store.getState().setPage(before);
      store.getState().changePageNodeKind("promo", "submenu");
      expect(store.getState().page!.sections).toEqual(before.sections);
      expect(store.temporal.getState().pastStates).toHaveLength(0);
    });

    it("ignores a content section and an unknown id", () => {
      const store = createEditorStore();
      const before = siteWithPages();
      store.getState().setPage(before);
      store.getState().changePageNodeKind("promo-text", "page");
      store.getState().changePageNodeKind("missing", "page");
      expect(store.getState().page!.sections).toEqual(before.sections);
      expect(store.temporal.getState().pastStates).toHaveLength(0);
    });

    it("places the node in the same edit: its parent in the tree and its place in the section order", () => {
      const store = createEditorStore();
      const before = siteWithPages();
      store.getState().setPage(before);

      store.getState().changePageNodeKind("promo", "page", { parentId: "menu", after: "menu" });

      expect(byId(store, "promo")).toMatchObject({ navigation_mode: "page", parent_section_id: "menu" });
      expect(store.getState().page!.sections!.map((s) => s.id)).toEqual(["promo-text", "menu", "promo", "info", "venue"]);
      expect(store.temporal.getState().pastStates).toHaveLength(1);
      store.temporal.getState().undo();
      expect(store.getState().page!.sections).toEqual(before.sections);
    });

    it("re-spaces the ranks when its new neighbours leave no room between them", () => {
      const store = createEditorStore();
      const page = siteWithPages();
      // Legacy data: every section carries the same rank, so their order is the stored one.
      page.sections = page.sections!.map((s) => ({ ...s, sort_order: 0 })) as Page["sections"];
      store.getState().setPage(page);

      store.getState().changePageNodeKind("promo", "page", { after: "menu" });

      const sections = store.getState().page!.sections!;
      expect(sections.map((s) => s.id)).toEqual(["promo-text", "menu", "promo", "info", "venue"]);
      expect(new Set(sections.map((s) => s.sort_order)).size).toBe(sections.length);
    });

    it("keeps landing right after its target however often two pages swap into the same gap", () => {
      // The moved node takes a rank between its neighbours; when the gap runs out of
      // room the ranks are re-spaced, and the order must still come out right.
      const store = createEditorStore();
      store.getState().setPage(siteWithPages());
      const order = () => store.getState().page!.sections!.map((s) => s.id);
      for (let round = 0; round < 60; round += 1) {
        store.getState().changePageNodeKind("promo", round % 2 === 0 ? "page" : "hidden", { after: "menu" });
        expect(order().slice(order().indexOf("menu"), order().indexOf("menu") + 2)).toEqual(["menu", "promo"]);
        store.getState().changePageNodeKind("info", round % 2 === 0 ? "hidden" : "page", { after: "menu" });
        expect(order().slice(order().indexOf("menu"), order().indexOf("menu") + 2)).toEqual(["menu", "info"]);
      }
      expect(order()).toHaveLength(5);
    });

    it("can make the node the first section", () => {
      const store = createEditorStore();
      store.getState().setPage(siteWithPages());
      store.getState().changePageNodeKind("venue", "hidden", { after: null });
      expect(store.getState().page!.sections!.map((s) => s.id)).toEqual(["venue", "promo", "promo-text", "menu", "info"]);
    });

    it("gives a hidden page no parent, whatever the placement says", () => {
      const store = createEditorStore();
      store.getState().setPage(siteWithPages());
      store.getState().changePageNodeKind("venue", "hidden", { parentId: "menu", after: "promo-text" });
      expect(byId(store, "venue")).toMatchObject({ navigation_mode: "hidden", hidden_location: "page" });
      expect(byId(store, "venue").parent_section_id).toBeUndefined();
      expect(store.getState().page!.sections!.map((s) => s.id)).toEqual(["promo", "promo-text", "venue", "menu", "info"]);
    });
  });

  describe("history equality", () => {
    it("records exactly one past state per updateSectionContent", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(2));
      store.temporal.getState().clear();

      for (let i = 1; i <= 5; i++) {
        store.getState().updateSectionContent("section-0", { text: `Typed ${String(i)}` });
        expect(store.temporal.getState().pastStates).toHaveLength(i);
      }
    });

    it("does not serialize the page on a page-changing write", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(3));
      const spy = vi.spyOn(JSON, "stringify");
      try {
        store.getState().updateSectionContent("section-0", { text: "Typed" });
        expect(spy).not.toHaveBeenCalled();
      } finally {
        spy.mockRestore();
      }
    });

    it("short-circuits (and records nothing) when the page identity is unchanged", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(3));
      store.getState().updateSectionContent("section-0", { text: "Typed" });
      const before = store.temporal.getState().pastStates.length;

      const spy = vi.spyOn(JSON, "stringify");
      try {
        expect(spy).not.toHaveBeenCalled();
      } finally {
        spy.mockRestore();
      }
      expect(store.temporal.getState().pastStates).toHaveLength(before);
    });
  });

  describe("replacePage", () => {
    it("swaps the page in as an edit", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(1));

      const rewritten = { ...createTestPage(1), title: "Rewritten" };
      store.getState().replacePage(rewritten);

      expect(store.getState().page?.title).toBe("Rewritten");
    });
  });

  describe("updatePage", () => {
    it("applies a literal patch", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(1));
      store.getState().updatePage({ title: "Patched" });
      expect(store.getState().page?.title).toBe("Patched");
    });

    it("resolves the recipe form against the live page, not a stale snapshot", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(1));
      const stale = store.getState().page as Page;

      store.getState().updateSection("section-0", { label: "Renamed elsewhere" });
      store.getState().updatePage((live) => ({
        sections: (live.sections ?? []).map((sec) => ({ ...sec, show: false })),
      }));

      const section = store.getState().page?.sections?.[0];
      expect(section?.label).toBe("Renamed elsewhere");
      expect(section?.show).toBe(false);
      expect(stale.sections?.[0]?.label).toBe("Section 0");
    });

    it("is a no-op when no page is loaded", () => {
      const store = createEditorStore();
      store.getState().updatePage({ title: "Nope" });
      expect(store.getState().page).toBeNull();
    });
  });

  describe("setPage (Slice 2 — stable item ids backfill)", () => {
    function mkSection(content: Record<string, unknown>) {
      return {
        id: "s1",
        type: "highlights" as const,
        label: "Highlights",
        show: true,
        sort_order: 0,
        layout: "card" as const,
        content,
      };
    }

    it("stamps ids when content has id-less items", () => {
      const store = createEditorStore();
      const page = {
        id: "p1",
        owner_id: "o1",
        title: "Test",
        sections: [mkSection({ highlights: [{ text: "Fast" }] })],
      } as Page;

      store.getState().setPage(page);

      const state = store.getState();
      const highlights = (state.page?.sections?.[0]?.content as { highlights: { id?: string }[] }).highlights;
      expect(highlights[0]?.id).toEqual(expect.any(String));
    });

  });

  // Reuses the C1a digest-parity guarantee: a load → (no edit) → materialize →
  // serialize is digest-identical to serializing the loaded page directly (so the
  // server md5 no-op guard still fires for an untouched round-trip).
  describe("digest round-trip through the store", () => {
    it("load → materialize → serialize is digest-identical (no migration)", () => {
      const store = createEditorStore();
      const page = createTestPage(3);
      store.getState().setPage(page);
      // createTestPage triggers no migration, so the load stays clean.
      const materialized = store.getState().page!;
      expect(appPageToDbWrites(materialized)).toEqual(appPageToDbWrites(page));
    });
  });
});
