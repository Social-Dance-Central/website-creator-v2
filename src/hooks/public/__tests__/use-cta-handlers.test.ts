import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useCTAHandlers } from "@/hooks/public/use-cta-handlers";
import type { Page, Section } from "@/types";

// ── Mocks ───────────────────────────────────────────────────────────────────

// usePreviewDocument falls back to global `document` with no provider.
// usePreviewNav returns null with no provider.
// goToSection is the only function we need to watch.
const { mockGoToSection } = vi.hoisted(() => ({
  mockGoToSection: vi.fn(),
}));

vi.mock("@/lib/public/section-navigation", () => ({
  goToSection: mockGoToSection,
}));

const mockWindowOpen = vi.fn();
// Override only window.open — spreading the Window instance would lose its
// class prototype (@typescript-eslint/no-misused-spread).
Object.defineProperty(globalThis.window, "open", {
  value: mockWindowOpen,
  writable: true,
});

// ── Fixtures ──────────────────────────────────────────────────────────────

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner",
    title: "Test Page",
    sections: [] as Section[],
    ...overrides,
  } as unknown as Page;
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe("useCTAHandlers — handleCTA whatsapp", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("opens a wa.me URL when type is whatsapp and not in preview", () => {
    const page = makePage({ main_cta_type: "whatsapp", main_cta_target: "+1 (555) 000-1234" });
    const { result } = renderHook(() => useCTAHandlers({ page }));

    act(() => {
      result.current.handleCTA();
    });

    expect(mockWindowOpen).toHaveBeenCalledWith(
      "https://wa.me/15550001234",
      "_blank",
    );
  });

  it("does nothing when type is whatsapp in preview mode", () => {
    const page = makePage({ main_cta_type: "whatsapp", main_cta_target: "15551234567" });
    const { result } = renderHook(() => useCTAHandlers({ page, isPreview: true }));

    act(() => {
      result.current.handleCTA();
    });

    expect(mockWindowOpen).not.toHaveBeenCalled();
  });
});

describe("useCTAHandlers — handleCTA url", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("opens a full URL when type is url and not in preview", () => {
    const page = makePage({ main_cta_type: "url", main_cta_target: "https://example.com" });
    const { result } = renderHook(() => useCTAHandlers({ page }));

    act(() => {
      result.current.handleCTA();
    });

    expect(mockWindowOpen).toHaveBeenCalledWith("https://example.com", "_blank");
  });

  it("prepends https:// when target has no scheme", () => {
    const page = makePage({ main_cta_type: "url", main_cta_target: "example.com" });
    const { result } = renderHook(() => useCTAHandlers({ page }));

    act(() => {
      result.current.handleCTA();
    });

    expect(mockWindowOpen).toHaveBeenCalledWith("https://example.com", "_blank");
  });

  it("does nothing when type is url in preview mode", () => {
    const page = makePage({ main_cta_type: "url", main_cta_target: "https://example.com" });
    const { result } = renderHook(() => useCTAHandlers({ page, isPreview: true }));

    act(() => {
      result.current.handleCTA();
    });

    expect(mockWindowOpen).not.toHaveBeenCalled();
  });
});

describe("useCTAHandlers — handleCTA url scheme safety (shared normalizeUrl)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("opens mailto: targets without mangling them into https://", () => {
    const page = makePage({ main_cta_type: "url", main_cta_target: "mailto:hi@example.com" });
    const { result } = renderHook(() => useCTAHandlers({ page }));

    act(() => {
      result.current.handleCTA();
    });

    expect(mockWindowOpen).toHaveBeenCalledWith("mailto:hi@example.com", "_blank");
  });

  it("opens tel: targets unchanged", () => {
    const page = makePage({ main_cta_type: "url", main_cta_target: "tel:+15551234567" });
    const { result } = renderHook(() => useCTAHandlers({ page }));

    act(() => {
      result.current.handleCTA();
    });

    expect(mockWindowOpen).toHaveBeenCalledWith("tel:+15551234567", "_blank");
  });

  it("neutralizes a javascript: target to '#'", () => {
    const page = makePage({ main_cta_type: "url", main_cta_target: "javascript:alert(1)" });
    const { result } = renderHook(() => useCTAHandlers({ page }));

    act(() => {
      result.current.handleCTA();
    });

    expect(mockWindowOpen).toHaveBeenCalledWith("#", "_blank");
  });
});

describe("useCTAHandlers — preview internal-path navigation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("navigates the preview pane when a url CTA targets an internal path", () => {
    const onPreviewNavigate = vi.fn();
    const page = makePage({ main_cta_type: "url", main_cta_target: "/about" });
    const { result } = renderHook(() =>
      useCTAHandlers({ page, isPreview: true, onPreviewNavigate }),
    );

    act(() => {
      result.current.handleCTA();
    });

    expect(onPreviewNavigate).toHaveBeenCalledWith("about");
    expect(mockWindowOpen).not.toHaveBeenCalled();
  });

  it("navigates to null (home) for the root internal path", () => {
    const onPreviewNavigate = vi.fn();
    const page = makePage({ main_cta_type: "url", main_cta_target: "/" });
    const { result } = renderHook(() =>
      useCTAHandlers({ page, isPreview: true, onPreviewNavigate }),
    );

    act(() => {
      result.current.handleCTA();
    });

    expect(onPreviewNavigate).toHaveBeenCalledWith(null);
  });

  it("does NOT navigate for an external url in preview", () => {
    const onPreviewNavigate = vi.fn();
    const page = makePage({ main_cta_type: "url", main_cta_target: "https://example.com" });
    const { result } = renderHook(() =>
      useCTAHandlers({ page, isPreview: true, onPreviewNavigate }),
    );

    act(() => {
      result.current.handleCTA();
    });

    expect(onPreviewNavigate).not.toHaveBeenCalled();
    expect(mockWindowOpen).not.toHaveBeenCalled();
  });

  it("does NOT navigate for a whatsapp CTA in preview", () => {
    const onPreviewNavigate = vi.fn();
    const page = makePage({ main_cta_type: "whatsapp", main_cta_target: "+15551234567" });
    const { result } = renderHook(() =>
      useCTAHandlers({ page, isPreview: true, onPreviewNavigate }),
    );

    act(() => {
      result.current.handleCTA();
    });

    expect(onPreviewNavigate).not.toHaveBeenCalled();
    expect(mockWindowOpen).not.toHaveBeenCalled();
  });
});

describe("useCTAHandlers — handleCTA scroll-to-section", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("calls goToSection with the target section id", () => {
    const sections = [{ id: "s1", type: "about" }] as unknown as Section[];
    const page = makePage({
      main_cta_type: "scroll-to-section",
      main_cta_target: "s1",
      sections,
    });
    const { result } = renderHook(() => useCTAHandlers({ page }));

    act(() => {
      result.current.handleCTA();
    });

    expect(mockGoToSection).toHaveBeenCalledWith(
      "s1",
      expect.objectContaining({ sections }),
    );
  });

  it("passes explicit type and target over page defaults", () => {
    const sections = [{ id: "s2", type: "highlights" }] as unknown as Section[];
    const page = makePage({
      main_cta_type: "url",
      main_cta_target: "https://fallback.com",
      sections,
    });
    const { result } = renderHook(() => useCTAHandlers({ page }));

    act(() => {
      result.current.handleCTA("scroll-to-section", "s2");
    });

    expect(mockGoToSection).toHaveBeenCalledWith(
      "s2",
      expect.objectContaining({ sections }),
    );
    expect(mockWindowOpen).not.toHaveBeenCalled();
  });
});

describe("useCTAHandlers — handleBottomCTA", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("inherits from main CTA when bottom CTA target is absent", () => {
    const page = makePage({
      main_cta_type: "url",
      main_cta_target: "https://main.example.com",
      bottom_cta_type: undefined,
      bottom_cta_target: undefined,
    });
    const { result } = renderHook(() => useCTAHandlers({ page }));

    act(() => {
      result.current.handleBottomCTA();
    });

    expect(mockWindowOpen).toHaveBeenCalledWith("https://main.example.com", "_blank");
  });

  it("uses bottom CTA own target when set", () => {
    const page = makePage({
      main_cta_type: "url",
      main_cta_target: "https://main.example.com",
      bottom_cta_type: "url",
      bottom_cta_target: "https://bottom.example.com",
    });
    const { result } = renderHook(() => useCTAHandlers({ page }));

    act(() => {
      result.current.handleBottomCTA();
    });

    expect(mockWindowOpen).toHaveBeenCalledWith("https://bottom.example.com", "_blank");
  });
});

describe("useCTAHandlers — handleFloatingCTA", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("inherits from main CTA when floating CTA target is absent", () => {
    const page = makePage({
      main_cta_type: "url",
      main_cta_target: "https://main.example.com",
      floating_cta_type: undefined,
      floating_cta_target: undefined,
    });
    const { result } = renderHook(() => useCTAHandlers({ page }));

    act(() => {
      result.current.handleFloatingCTA();
    });

    expect(mockWindowOpen).toHaveBeenCalledWith("https://main.example.com", "_blank");
  });

  it("uses floating CTA own target when set", () => {
    const page = makePage({
      main_cta_type: "url",
      main_cta_target: "https://main.example.com",
      floating_cta_type: "url",
      floating_cta_target: "https://floating.example.com",
    });
    const { result } = renderHook(() => useCTAHandlers({ page }));

    act(() => {
      result.current.handleFloatingCTA();
    });

    expect(mockWindowOpen).toHaveBeenCalledWith("https://floating.example.com", "_blank");
  });
});
