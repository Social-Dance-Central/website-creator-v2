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
});
