import { createEditorStore, ensureItemIds } from "@/store/editor-store";
import { DEFAULT_SECTION_LABELS } from "@/constants/defaults";
import type { Page, Section } from "@/types";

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

describe("editor-store", () => {
  describe("initial state", () => {
    it("has null page and clean saveStatus", () => {
      const store = createEditorStore();
      const state = store.getState();
      expect(state.page).toBeNull();
      expect(state.saveStatus).toBe("clean");
      expect(state.blogPosts).toEqual([]);
      expect(state.lastSavedAt).toBeNull();
    });
  });

  describe("setPage", () => {
    it("sets the page and resets saveStatus to clean", () => {
      const store = createEditorStore();
      const page = createTestPage();
      store.getState().markDirty();
      store.getState().setPage(page);
      const state = store.getState();
      expect(state.page).toEqual(page);
      expect(state.saveStatus).toBe("clean");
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

    it("marks saveStatus dirty", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage());
      store.getState().addSection("enhanced_gallery");
      expect(store.getState().saveStatus).toBe("dirty");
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

    it("marks saveStatus dirty", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(2));
      const id = store.getState().page!.sections![0]!.id;
      store.getState().removeSection(id);
      expect(store.getState().saveStatus).toBe("dirty");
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

    it("marks saveStatus dirty", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage());
      const id = store.getState().page!.sections![0]!.id;
      store.getState().updateSectionContent(id, { text: "hello" });
      expect(store.getState().saveStatus).toBe("dirty");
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

    it("marks saveStatus dirty", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage());
      const id = store.getState().page!.sections![0]!.id;
      store.getState().updateSection(id, { label: "X" });
      expect(store.getState().saveStatus).toBe("dirty");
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
      // `about` allows card-half; `form` is wide-only, so it must fall back to "card".
      store.getState().updateSection(id, { layout: "card-half" });
      store.getState().changeSectionType(id, "form");
      const section = store.getState().page!.sections!.find((s) => s.id === id);
      expect(section?.layout).toBe("card");
    });

    it("keeps a layout the new type still allows", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage());
      const id = store.getState().page!.sections![0]!.id;
      // Both `about` and `enhanced_gallery` allow card-half, so it is preserved.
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

    it("marks saveStatus dirty", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage());
      const id = store.getState().page!.sections![0]!.id;
      store.getState().markSaved();
      store.getState().changeSectionType(id, "enhanced_gallery");
      expect(store.getState().saveStatus).toBe("dirty");
    });

    it("is a no-op when the new type equals the current type", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage());
      const id = store.getState().page!.sections![0]!.id;
      const before = store.getState().page!.sections!.find((s) => s.id === id);
      const contentBefore = before?.content;
      store.getState().markSaved();
      store.getState().changeSectionType(id, "about");
      const after = store.getState().page!.sections!.find((s) => s.id === id);
      expect(after?.content).toEqual(contentBefore);
      expect(store.getState().saveStatus).toBe("clean");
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
      // Only pass first two IDs — third should be appended
      const partialIds = [sections[1]!.id, sections[0]!.id];
      store.getState().reorderSections(partialIds);
      const result = store.getState().page!.sections!;
      expect(result).toHaveLength(3);
      expect(result[2]?.id).toBe(sections[2]!.id);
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

  describe("save lifecycle", () => {
    it("marks undo and redo dirty after saving, without creating extra history", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage());
      store.temporal.getState().clear();
      store.getState().updatePage({ title: "Saved edit" });
      store.getState().markSaved();
      store.temporal.getState().undo();
      expect(store.getState().saveStatus).toBe("dirty");
      expect(store.temporal.getState().pastStates).toHaveLength(0);
      expect(store.temporal.getState().futureStates).toHaveLength(1);
      store.getState().markSaved();
      store.temporal.getState().redo();
      expect(store.getState().page?.title).toBe("Saved edit");
      expect(store.getState().saveStatus).toBe("dirty");
      expect(store.temporal.getState().pastStates).toHaveLength(1);
      expect(store.temporal.getState().futureStates).toHaveLength(0);
      store.getState().markSaved();
      store.temporal.getState().redo();
      expect(store.getState().saveStatus).toBe("clean");
    });

    it("markDirty → markSaving → markSaved sets lastSavedAt", () => {
      const store = createEditorStore();
      store.getState().markDirty();
      expect(store.getState().saveStatus).toBe("dirty");
      store.getState().markSaving();
      expect(store.getState().saveStatus).toBe("saving");
      store.getState().markSaved();
      expect(store.getState().saveStatus).toBe("clean");
      expect(store.getState().lastSavedAt).toBeInstanceOf(Date);
    });

    it("markError sets error status", () => {
      const store = createEditorStore();
      store.getState().markError();
      expect(store.getState().saveStatus).toBe("error");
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
      // original is still at index 1, duplicate is at index 2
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

    it("sets saveStatus to dirty", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(2));
      const id = store.getState().page!.sections![0]!.id;
      store.getState().duplicateSection(id);
      expect(store.getState().saveStatus).toBe("dirty");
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
    // A page = a metadata page node plus content sections attached under it.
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
      // 3 originals + node copy + 2 child copies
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
      // original slug is untouched
      expect(sections.find((s) => s.id === "node-1")!.page_slug).toBe("about");
    });

    it("assigns fresh ids to the node and children (no shared references)", () => {
      const store = createEditorStore();
      store.getState().setPage(createPageWithSubPage());
      const newId = store.getState().duplicatePageNode("node-1");
      const sections = store.getState().page!.sections!;
      const ids = sections.map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length); // all unique
      expect(newId).not.toBe("node-1");
    });

    it("inserts the copied block right after the original node and re-indexes sort_order", () => {
      const store = createEditorStore();
      store.getState().setPage(createPageWithSubPage());
      const newId = store.getState().duplicatePageNode("node-1");
      const sections = store.getState().page!.sections!;
      sections.forEach((s, i) => { expect(s.sort_order).toBe(i); });
      // The copy block (node + its children) is spliced right after the original node:
      // node-1, copyNode, copyChild1, copyChild2, child-1, child-2
      expect(sections[0]!.id).toBe("node-1");
      expect(sections[1]!.id).toBe(newId);
      expect(sections[2]!.hidden_parent_id).toBe(newId);
      expect(sections[3]!.hidden_parent_id).toBe(newId);
    });

    it("sets saveStatus to dirty and returns the new node id", () => {
      const store = createEditorStore();
      store.getState().setPage(createPageWithSubPage());
      const newId = store.getState().duplicatePageNode("node-1");
      expect(newId).toBeTruthy();
      expect(store.getState().saveStatus).toBe("dirty");
    });

    it("returns null for a non-existent or non-page-node id", () => {
      const store = createEditorStore();
      store.getState().setPage(createPageWithSubPage());
      expect(store.getState().duplicatePageNode("missing")).toBeNull();
      // child-1 is content, not a page node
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
      // Make 35 changes
      for (let i = 0; i < 35; i++) {
        store.getState().updatePage({ title: `Title ${String(i)}` });
      }
      // Undo 35 times — only 30 should be possible
      for (let i = 0; i < 35; i++) {
        store.temporal.getState().undo();
      }
      // After exhausting undo, pastStates should be empty
      expect(store.temporal.getState().pastStates).toHaveLength(0);
      // The title should be at most 5 steps from the start (35 - 30 = 5th change)
      const title = store.getState().page!.title;
      expect(title).toBe("Title 4");
    });

    it("saveStatus changes do not create undo entries", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage());
      store.temporal.getState().clear();
      // Only save status changes — no page mutations
      store.getState().markDirty();
      store.getState().markSaving();
      store.getState().markSaved();
      // partialize only snapshots page, so these should not add past states
      expect(store.temporal.getState().pastStates).toHaveLength(0);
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
      expect(store.getState().saveStatus).toBe("dirty");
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
      // root → mid → leaf: deleting `mid` should re-parent `leaf` to `root`,
      // not drop it to the top level.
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

  // P1: the zundo `equality` runs on every store write (i.e. every keystroke).
  // It used to JSON.stringify each top-level page key on both sides; under immer
  // a shallow per-key `===` is exact, and must never serialize anything.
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
        // Save-status transitions leave `page` untouched.
        store.getState().markSaving();
        store.getState().markSaved();
        expect(spy).not.toHaveBeenCalled();
      } finally {
        spy.mockRestore();
      }
      expect(store.temporal.getState().pastStates).toHaveLength(before);
    });
  });

  describe("replacePage", () => {
    it("swaps the page in and marks it dirty (unlike setPage, which loads clean)", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(1));
      expect(store.getState().saveStatus).toBe("clean");

      const rewritten = { ...createTestPage(1), title: "Rewritten" };
      store.getState().replacePage(rewritten);

      expect(store.getState().page?.title).toBe("Rewritten");
      expect(store.getState().saveStatus).toBe("dirty");
    });
  });

  describe("updatePage", () => {
    it("applies a literal patch", () => {
      const store = createEditorStore();
      store.getState().setPage(createTestPage(1));
      store.getState().updatePage({ title: "Patched" });
      expect(store.getState().page?.title).toBe("Patched");
      expect(store.getState().saveStatus).toBe("dirty");
    });

    // C8: the recipe form is what makes read-modify-write safe — it must see
    // every write that landed after the caller last rendered.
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
      expect(store.getState().saveStatus).toBe("clean");
    });
  });
});

function mkSection(overrides: Partial<Section> = {}): Section {
  return {
    id: "s1",
    type: "highlights",
    label: "Highlights",
    show: true,
    sort_order: 0,
    layout: "card",
    content: {},
    ...overrides,
  } as Section;
}

describe("ensureItemIds (Slice 2 — stable item ids)", () => {
  it("returns the same array unchanged when every item already has an id", () => {
    const sections = [
      mkSection({ content: { highlights: [{ id: "h1", text: "Fast" }] } }),
    ];
    expect(ensureItemIds(sections)).toBe(sections);
  });

  it("returns the same array unchanged when the content has no item arrays", () => {
    const sections = [mkSection({ type: "about", content: { text: "hi" } })];
    expect(ensureItemIds(sections)).toBe(sections);
  });

  it("stamps a fresh id on any item missing one, across all six item arrays", () => {
    const sections = [
      mkSection({
        id: "s-highlights",
        type: "highlights",
        content: { highlights: [{ text: "Fast" }, { id: "keep", text: "Reliable" }] },
      }),
      mkSection({
        id: "s-info",
        type: "info",
        content: { items: [{ title: "Q", content: "A" }] },
      }),
      mkSection({
        id: "s-attrs",
        type: "attributes",
        content: { attributes: [{ label: "Accessible" }] },
      }),
      mkSection({
        id: "s-links",
        type: "links",
        content: { links: [{ label: "Buy", type: "url", target: "/x" }] },
      }),
      mkSection({
        id: "s-testimonials",
        type: "testimonials",
        content: { testimonials: [{ quote: "Great!" }] },
      }),
      mkSection({
        id: "s-pricing",
        type: "pricing",
        content: { tiers: [{ name: "Basic", price: 0, features: [] }] },
      }),
    ];

    const migrated = ensureItemIds(sections);

    expect(migrated).not.toBe(sections);
    const byId = new Map(migrated.map((s) => [s.id, s]));
    const highlights = (byId.get("s-highlights")?.content as { highlights: { id?: string; text: string }[] }).highlights;
    expect(highlights[0]?.id).toEqual(expect.any(String));
    expect(highlights[1]?.id).toBe("keep"); // untouched item keeps its existing id
    const items = (byId.get("s-info")?.content as { items: { id?: string }[] }).items;
    expect(items[0]?.id).toEqual(expect.any(String));
    const attributes = (byId.get("s-attrs")?.content as { attributes: { id?: string }[] }).attributes;
    expect(attributes[0]?.id).toEqual(expect.any(String));
    const links = (byId.get("s-links")?.content as { links: { id?: string }[] }).links;
    expect(links[0]?.id).toEqual(expect.any(String));
    const testimonials = (byId.get("s-testimonials")?.content as { testimonials: { id?: string }[] }).testimonials;
    expect(testimonials[0]?.id).toEqual(expect.any(String));
    const tiers = (byId.get("s-pricing")?.content as { tiers: { id?: string }[] }).tiers;
    expect(tiers[0]?.id).toEqual(expect.any(String));

    // Untouched sections are not cloned (reference-equality holds per-section).
    expect(migrated[1]).not.toBe(sections[1]); // s-info was migrated
  });

  it("is idempotent: running it twice does not change ids or reallocate", () => {
    const sections = [
      mkSection({ content: { highlights: [{ text: "Fast" }] } }),
    ];
    const once = ensureItemIds(sections);
    const twice = ensureItemIds(once);
    expect(twice).toBe(once);
  });
});

describe("setPage (Slice 2 — stable item ids backfill)", () => {
  it("marks the page dirty and stamps ids when content has id-less items", () => {
    const store = createEditorStore();
    const page = {
      id: "p1",
      owner_id: "o1",
      title: "Test",
      sections: [mkSection({ content: { highlights: [{ text: "Fast" }] } })],
    } as Page;

    store.getState().setPage(page);

    const state = store.getState();
    expect(state.saveStatus).toBe("dirty");
    const highlights = (state.page?.sections?.[0]?.content as { highlights: { id?: string }[] }).highlights;
    expect(highlights[0]?.id).toEqual(expect.any(String));
  });

  it("stays clean when every item already has an id", () => {
    const store = createEditorStore();
    const page = {
      id: "p1",
      owner_id: "o1",
      title: "Test",
      sections: [mkSection({ content: { highlights: [{ id: "h1", text: "Fast" }] } })],
    } as Page;

    store.getState().setPage(page);

    expect(store.getState().saveStatus).toBe("clean");
  });
});
