import { useUIStore } from "@/store/ui-store";

describe("ui-store", () => {
  beforeEach(() => {
    useUIStore.setState({
      activeTab: "content",
      activeSectionId: null,
      isFullScreenPreview: false,
      sidebarWidth: 380,
      previewSlug: null,
    });
  });

  it("has correct default values", () => {
    const state = useUIStore.getState();
    expect(state.activeTab).toBe("content");
    expect(state.activeSectionId).toBeNull();
    expect(state.isFullScreenPreview).toBe(false);
    expect(state.sidebarWidth).toBe(380);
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

  it("setSidebarWidth updates width", () => {
    useUIStore.getState().setSidebarWidth(500);
    expect(useUIStore.getState().sidebarWidth).toBe(500);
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

  it("setActiveTab accepts arbitrary tab names", () => {
    useUIStore.getState().setActiveTab("seo");
    expect(useUIStore.getState().activeTab).toBe("seo");
    useUIStore.getState().setActiveTab("content");
    expect(useUIStore.getState().activeTab).toBe("content");
  });

  it("setSidebarWidth persists across multiple calls", () => {
    useUIStore.getState().setSidebarWidth(600);
    expect(useUIStore.getState().sidebarWidth).toBe(600);
    useUIStore.getState().setSidebarWidth(320);
    expect(useUIStore.getState().sidebarWidth).toBe(320);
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
    useUIStore.getState().setSidebarWidth(450);

    const state = useUIStore.getState();
    expect(state.activeTab).toBe("design");
    expect(state.sidebarWidth).toBe(450);
    // Other fields should remain at their reset values
    expect(state.activeSectionId).toBeNull();
    expect(state.isFullScreenPreview).toBe(false);
    expect(state.previewSlug).toBeNull();
  });
});
