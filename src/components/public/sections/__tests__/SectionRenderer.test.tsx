import { describe, it, expect, vi, beforeAll } from "vitest";
import { render, act, waitFor } from "@testing-library/react";
import { SectionRenderer } from "@/components/public/sections/SectionRenderer";
import { SECTION_TYPE } from "@/constants/section-types";
import type { Section, EffectiveColors, StyleSettings } from "@/types";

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

const EFFECTIVE_COLORS: EffectiveColors = {
  logo: "",
  banner: "",
  heroImage: "",
  primary: "#3b82f6",
  secondary: "#6366f1",
  accent: "#f59e0b",
  background: "#0f172a",
  surface: "#1e293b",
  text: "#f8fafc",
  heading: "#ffffff",
  secondaryText: "#94a3b8",
  border: "#334155",
  cardBg: "#1e293b",
  cardText: "#f8fafc",
  glow: "#3b82f6",
  navBg: "#0f172a",
  navText: "#ffffff",
  footerBg: "#0f172a",
  footerText: "#94a3b8",
  heroOverlay: "rgba(0,0,0,0.5)",
  ctaText: "#ffffff",
  badge: "#3b82f6",
  badgeText: "#ffffff",
} as unknown as EffectiveColors;

const STYLE_SETTINGS: StyleSettings = {
  animationStyle: "none",
  animationSpeed: "normal",
  ctaAnimationType: "none",
  floatingCtaAnimationType: "none",
  bottomCtaAnimationType: "none",
  sectionAnimationType: "none",
  cardBorderRadius: "md",
  cardShadowIntensity: "normal",
  gradientDirection: "to-br",
  buttonStyle: "solid",
  fontHeading: "Inter",
  fontBody: "Inter",
} as unknown as StyleSettings;

function makeSection(
  type: string,
  content: Record<string, unknown> = {},
  extra: Partial<Section> = {},
): Section {
  return {
    id: "sec-1",
    type,
    label: "Test Section",
    show: true,
    layout: "card",
    background_type: "default",
    navigation_mode: "menu",
    content,
    ...extra,
  } as unknown as Section;
}

async function renderSection(
  type: string,
  content: Record<string, unknown> = {},
  extra: Partial<Section> = {},
) {
  let result!: ReturnType<typeof render>;
  await act(async () => {
    result = render(
      <SectionRenderer
        section={makeSection(type, content, extra)}
        effectiveColors={EFFECTIVE_COLORS}
        styleSettings={STYLE_SETTINGS}
      />,
    );
  });
  // Wait for the lazy-loaded component to resolve through Suspense
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  return result;
}

describe("SectionRenderer — DOWNLOADS", () => {
  it("renders the downloads empty state for a downloads section with no files", async () => {
    const { findByText } = await renderSection(SECTION_TYPE.DOWNLOADS, { files: [] });
    expect(await findByText("No files available for download.")).toBeTruthy();
  });
});

describe("SectionRenderer — COUNTDOWN", () => {
  it("renders the countdown prompt when no date is set", async () => {
    const { findByText } = await renderSection(SECTION_TYPE.COUNTDOWN, {});
    expect(await findByText("Set a target date to display the countdown")).toBeTruthy();
  });
});

describe("SectionRenderer — GALLERY", () => {
  it("renders the gallery empty state for a gallery section with no images", async () => {
    const { findByText } = await renderSection(SECTION_TYPE.GALLERY, { images: [] });
    expect(await findByText("No images added yet")).toBeTruthy();
  });
});

describe("SectionRenderer — ENHANCED_GALLERY", () => {
  it("renders the enhanced gallery empty state when no images are provided", async () => {
    const { findByText } = await renderSection(SECTION_TYPE.ENHANCED_GALLERY, {
      enhancedGalleryImages: [],
    });
    expect(await findByText("No images added yet")).toBeTruthy();
  });
});

describe("SectionRenderer — FORM", () => {
  it("renders the form empty state when no fields are provided", async () => {
    const { findByText } = await renderSection(SECTION_TYPE.FORM, { fields: [] });
    expect(await findByText("No form fields added yet")).toBeTruthy();
  });
});

describe("SectionRenderer — TICKET_TAILOR", () => {
  it("renders the ticket tailor placeholder when no shortcode is provided", async () => {
    const { findByText } = await renderSection(SECTION_TYPE.TICKET_TAILOR, {});
    expect(await findByText("No TicketTailor embed configured")).toBeTruthy();
  });
});

describe("SectionRenderer — EMPTY", () => {
  it("renders nothing for an empty spacer section", async () => {
    const { container } = await renderSection(SECTION_TYPE.EMPTY, {});
    // After suspense resolves the EMPTY type returns null — no text content
    await waitFor(() => {
      expect(container.querySelector("[aria-hidden]")).toBeNull();
    });
    expect(container.textContent?.trim()).toBe("");
  });
});

describe("SectionRenderer — unknown type", () => {
  it("renders the unknown section fallback for an unrecognized type", async () => {
    const { findByText } = await renderSection("not_a_real_section_type", {});
    expect(await findByText(/Unknown section type/)).toBeTruthy();
  });
});

describe("SectionRenderer — ABOUT", () => {
  it("renders the about section without errors (suspense resolves)", async () => {
    // AboutSection renders rich text — we just verify suspense resolves without throwing
    const { container } = await renderSection(SECTION_TYPE.ABOUT, { text: "" });
    await waitFor(() => {
      expect(container.querySelector("[aria-hidden]")).toBeNull();
    });
    expect(container).toBeTruthy();
  });
});
