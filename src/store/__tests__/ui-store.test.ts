import { useUIStore } from "@/store/ui-store";
import { EDITOR_TABS, EDITOR_ADMIN_TAB } from "@/constants/editor-tabs";

describe("ui-store", () => {
  beforeEach(() => {
    useUIStore.setState({
      activeTab: "content",
      activeSectionId: null,
      isFullScreenPreview: false,
      previewSlug: null,
    });
  });

  it("has correct default values", () => {
    const state = useUIStore.getState();
    expect(state.activeTab).toBe("content");
    expect(state.activeSectionId).toBeNull();
    expect(state.isFullScreenPreview).toBe(false);
    expect(state.previewSlug).toBeNull();
  });

  it("setActiveTab changes the active tab", () => {
    useUIStore.getState().setActiveTab("design");
    expect(useUIStore.getState().activeTab).toBe("design");
  });

  it("toggleFullScreenPreview toggles the flag", () => {
    expect(useUIStore.getState().isFullScreenPreview).toBe(false);
    useUIStore.getState().toggleFullScreenPreview();
    expect(useUIStore.getState().isFullScreenPreview).toBe(true);
    useUIStore.getState().toggleFullScreenPreview();
    expect(useUIStore.getState().isFullScreenPreview).toBe(false);
  });

  it("setActiveSectionId updates the active section", () => {
    useUIStore.getState().setActiveSectionId("section-42");
    expect(useUIStore.getState().activeSectionId).toBe("section-42");
    useUIStore.getState().setActiveSectionId(null);
    expect(useUIStore.getState().activeSectionId).toBeNull();
  });

  it("setPreviewSlug updates the slug", () => {
    useUIStore.getState().setPreviewSlug("my-event");
    expect(useUIStore.getState().previewSlug).toBe("my-event");
  });

  // --- additional coverage of remaining branches ---

  it("setPreviewSlug accepts null to clear the slug", () => {
    useUIStore.getState().setPreviewSlug("some-event");
    useUIStore.getState().setPreviewSlug(null);
    expect(useUIStore.getState().previewSlug).toBeNull();
  });

  it("setActiveTab accepts every registered tab, including the admin one", () => {
    for (const tab of [...EDITOR_TABS.map((t) => t.value), EDITOR_ADMIN_TAB.value]) {
      useUIStore.getState().setActiveTab(tab);
      expect(useUIStore.getState().activeTab).toBe(tab);
    }
  });

  it("setActiveTab ignores a value that is not a registered tab", () => {
    useUIStore.getState().setActiveTab("design");
    // e.g. a stale value from an older build, or an untyped base-ui callback.
    useUIStore.getState().setActiveTab("seo");
    expect(useUIStore.getState().activeTab).toBe("design");
  });

  it("toggleFullScreenPreview is idempotent across many calls", () => {
    // Start: false
    for (let i = 0; i < 5; i++) {
      useUIStore.getState().toggleFullScreenPreview();
    }
    // After odd number of toggles, should be true
    expect(useUIStore.getState().isFullScreenPreview).toBe(true);
  });

  it("state slices are independent — changing one does not affect others", () => {
    useUIStore.getState().setActiveTab("design");
    useUIStore.getState().setPreviewSlug("my-event");

    const state = useUIStore.getState();
    expect(state.activeTab).toBe("design");
    expect(state.previewSlug).toBe("my-event");
    // Other fields should remain at their reset values
    expect(state.activeSectionId).toBeNull();
    expect(state.isFullScreenPreview).toBe(false);
  });
});
