/**
 * Additional SectionRenderer tests — extends the table-driven coverage with
 * more section types: HIGHLIGHTS, BLOG, LINKS, ATTRIBUTES, INFO, VIDEO,
 * IMAGE, LOCATION, DETAILS, PRICING, HTML_BLOCK, BUTTON, SCRIPT-like types.
 */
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
    layout: "default",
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
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  return result;
}

// ---------------------------------------------------------------------------
// HIGHLIGHTS
// ---------------------------------------------------------------------------
describe("SectionRenderer — HIGHLIGHTS", () => {
  it("renders the highlights empty state when no highlights are provided", async () => {
    const { findByText } = await renderSection(SECTION_TYPE.HIGHLIGHTS, { highlights: [] });
    expect(await findByText("No highlights added yet")).toBeTruthy();
  });

  it("renders a highlight item when one is provided", async () => {
    const { findByText } = await renderSection(SECTION_TYPE.HIGHLIGHTS, {
      highlights: [{ text: "Great feature", icon: "Star" }],
    });
    expect(await findByText("Great feature")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// BLOG
// ---------------------------------------------------------------------------
describe("SectionRenderer — BLOG", () => {
  it("renders the blog empty state when no posts are provided", async () => {
    const { findByText } = await renderSection(SECTION_TYPE.BLOG, { posts: [] });
    expect(await findByText("No posts published yet.")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// LINKS
// ---------------------------------------------------------------------------
describe("SectionRenderer — LINKS", () => {
  it("renders the links empty state when no links are provided", async () => {
    const { findByText } = await renderSection(SECTION_TYPE.LINKS, { links: [] });
    expect(await findByText("No links added yet")).toBeTruthy();
  });

  it("renders a link anchor when a valid link is provided", async () => {
    const { findByRole } = await renderSection(SECTION_TYPE.LINKS, {
      links: [{ label: "Our Website", type: "url", target: "https://example.com" }],
    });
    expect(await findByRole("link", { name: /Our Website/i })).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// ATTRIBUTES
// ---------------------------------------------------------------------------
describe("SectionRenderer — ATTRIBUTES", () => {
  it("renders the attributes section without crashing (suspense resolves)", async () => {
    const { container } = await renderSection(SECTION_TYPE.ATTRIBUTES, { attributes: [] });
    await waitFor(() => { expect(container).toBeTruthy(); });
  });
});

// ---------------------------------------------------------------------------
// INFO (FAQ / accordion)
// ---------------------------------------------------------------------------
describe("SectionRenderer — INFO", () => {
  it("renders the info section without crashing (suspense resolves)", async () => {
    const { container } = await renderSection(SECTION_TYPE.INFO, { items: [] });
    await waitFor(() => { expect(container).toBeTruthy(); });
  });
});

// ---------------------------------------------------------------------------
// IMAGE
// ---------------------------------------------------------------------------
describe("SectionRenderer — IMAGE", () => {
  it("renders the image section without crashing (suspense resolves)", async () => {
    const { container } = await renderSection(SECTION_TYPE.IMAGE, {});
    await waitFor(() => { expect(container).toBeTruthy(); });
  });
});

// ---------------------------------------------------------------------------
// VIDEO
// ---------------------------------------------------------------------------
describe("SectionRenderer — VIDEO", () => {
  it("renders the video section without crashing (suspense resolves)", async () => {
    const { container } = await renderSection(SECTION_TYPE.VIDEO, {});
    await waitFor(() => { expect(container).toBeTruthy(); });
  });
});

// ---------------------------------------------------------------------------
// LOCATION
// ---------------------------------------------------------------------------
describe("SectionRenderer — LOCATION", () => {
  it("renders the location section without crashing (suspense resolves)", async () => {
    const { container } = await renderSection(SECTION_TYPE.LOCATION, {});
    await waitFor(() => { expect(container).toBeTruthy(); });
  });
});

// ---------------------------------------------------------------------------
// DETAILS
// ---------------------------------------------------------------------------
describe("SectionRenderer — DETAILS", () => {
  it("renders the details section without crashing (suspense resolves)", async () => {
    const { container } = await renderSection(SECTION_TYPE.DETAILS, {});
    await waitFor(() => { expect(container).toBeTruthy(); });
  });
});

// ---------------------------------------------------------------------------
// PRICING
// ---------------------------------------------------------------------------
describe("SectionRenderer — PRICING", () => {
  it("renders the pricing section without crashing (suspense resolves)", async () => {
    const { container } = await renderSection(SECTION_TYPE.PRICING, { tiers: [] });
    await waitFor(() => { expect(container).toBeTruthy(); });
  });
});

// ---------------------------------------------------------------------------
// HTML_BLOCK
// ---------------------------------------------------------------------------
describe("SectionRenderer — HTML_BLOCK", () => {
  it("renders the HTML block section without crashing (suspense resolves)", async () => {
    const { container } = await renderSection(SECTION_TYPE.HTML_BLOCK, { html: "<p>hello</p>" });
    await waitFor(() => { expect(container).toBeTruthy(); });
  });
});

// ---------------------------------------------------------------------------
// BUTTON
// ---------------------------------------------------------------------------
describe("SectionRenderer — BUTTON", () => {
  it("renders the button section without crashing (suspense resolves)", async () => {
    const { container } = await renderSection(SECTION_TYPE.BUTTON, {});
    await waitFor(() => { expect(container).toBeTruthy(); });
  });
});

// ---------------------------------------------------------------------------
// FESTIVAL: SCHEDULE / TEAMS / SESSION_LIST (read through the real wiring)
// ---------------------------------------------------------------------------

const FESTIVAL_CONTENT = {
  days: [{ id: "sat", label: "Saturday" }],
  rooms: [{ id: "r1", name: "Room 1" }],
  teams: [{ id: "pir", name: "Piroufae", fullName: "The Piroufae Collective", color: "#1FAF7B" }],
  sessions: [{ id: "styling", dayId: "sat", title: "Piroufae Styling", artists: "Ola", start: "16:15", roomId: "r1", teamId: "pir" }],
};

const TEAMS_ON = { app_mode: true, app_teams: true };

async function renderWithPage(section: Section, pageExtra: Record<string, unknown> = TEAMS_ON, isPreview = false) {
  const page = { id: "p1", ...pageExtra, sections: [makeSection(SECTION_TYPE.SCHEDULE, FESTIVAL_CONTENT, { id: "sched" }), section] };
  let result!: ReturnType<typeof render>;
  await act(async () => {
    result = render(
      <SectionRenderer
        section={section}
        page={page as never}
        effectiveColors={EFFECTIVE_COLORS}
        styleSettings={STYLE_SETTINGS}
        isPreview={isPreview}
      />,
    );
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  return result;
}

describe("SectionRenderer — festival sections", () => {
  it("passes teams to the schedule so team sessions are styled", async () => {
    const { container } = await renderWithPage(makeSection(SECTION_TYPE.SCHEDULE, FESTIVAL_CONTENT, { id: "sched" }));
    await waitFor(() => {
      expect(container.querySelector('[data-schedule-session="styling"]')).toHaveAttribute("data-team", "pir");
    });
  });

  it("renders no team data while Teams & scores is off", async () => {
    const { container } = await renderWithPage(makeSection(SECTION_TYPE.SCHEDULE, FESTIVAL_CONTENT, { id: "sched" }), { app_mode: true });
    await waitFor(() => {
      expect(container.querySelector('[data-schedule-session="styling"]')).not.toBeNull();
    });
    expect(container.querySelector('[data-schedule-session="styling"]')).not.toHaveAttribute("data-team");

    const teams = await renderWithPage(makeSection(SECTION_TYPE.TEAMS, {}, { id: "fac" }), { app_mode: true });
    expect(teams.container.querySelector("[data-team]")).toBeNull();
  });

  it("offers my-schedule bookmarks by default, and none with the My schedule plugin off", async () => {
    // Already-seen tutorial: its popup would otherwise hide the page from the accessibility tree.
    localStorage.setItem("schedule-tutorial-seen", "1");
    const on = await renderWithPage(makeSection(SECTION_TYPE.SCHEDULE, FESTIVAL_CONTENT, { id: "sched" }), { app_mode: true });
    await waitFor(() => {
      expect(on.getByRole("button", { name: /^My schedule/ })).toBeInTheDocument();
    });
    on.unmount();

    const off = await renderWithPage(
      makeSection(SECTION_TYPE.SCHEDULE, FESTIVAL_CONTENT, { id: "sched" }),
      { app_mode: true, app_my_schedule: false },
    );
    await waitFor(() => {
      expect(off.container.querySelector('[data-schedule-session="styling"]')).not.toBeNull();
    });
    expect(off.queryByRole("button", { name: /^My schedule/ })).not.toBeInTheDocument();
  });

  it("shows the first-visit schedule tutorial on public pages but never in the editor preview", async () => {
    localStorage.clear();
    const sched = makeSection(SECTION_TYPE.SCHEDULE, FESTIVAL_CONTENT, { id: "sched" });
    const preview = await renderWithPage(sched, { app_mode: true }, true);
    await waitFor(() => {
      expect(preview.container.querySelector('[data-schedule-session="styling"]')).not.toBeNull();
    });
    expect(preview.queryByRole("dialog")).not.toBeInTheDocument();
    preview.unmount();

    const pub = await renderWithPage(sched, { app_mode: true });
    await waitFor(() => {
      expect(pub.getByRole("dialog", { name: "Plan your schedule!" })).toBeInTheDocument();
    });
    localStorage.clear();
  });

  it("renders teams from the page's schedule", async () => {
    const { container } = await renderWithPage(makeSection(SECTION_TYPE.TEAMS, {}, { id: "fac" }));
    await waitFor(() => {
      expect(container.querySelector('[data-team="pir"]')).toHaveTextContent("Piroufae Styling");
    });
  });

  it("renders a session list from the page's schedule", async () => {
    const section = makeSection(SECTION_TYPE.SESSION_LIST, { entries: [{ id: "e", kind: "team", sessionId: "styling" }] }, { id: "list" });
    const { container } = await renderWithPage(section);
    await waitFor(() => {
      expect(container).toHaveTextContent("The Piroufae Collective");
    });
  });
});
