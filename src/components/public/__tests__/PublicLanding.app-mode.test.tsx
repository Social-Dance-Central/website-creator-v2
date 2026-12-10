import { describe, it, expect, vi, beforeAll } from "vitest";

beforeAll(() => {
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
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { Page, Section } from "@/types";

vi.mock("@/components/public/sections/SectionRenderer", () => ({
  SectionRenderer: ({ section }: { section: Section }) => (
    <div data-testid={`section-renderer-${section.id}`} />
  ),
}));

vi.mock("@/components/public/hero/HeroSection", () => ({
  HeroSection: () => <div data-testid="hero-section" />,
}));

vi.mock("@/hooks/public/use-schema-org", () => ({ useSchemaOrg: vi.fn() }));
vi.mock("@/hooks/public/use-hash-scroll", () => ({ useHashScroll: vi.fn() }));

import { PublicLanding } from "@/components/public/PublicLanding";

function makeSection(overrides: Partial<Section> & { id: string }): Section {
  return {
    type: "about",
    label: overrides.label ?? "About",
    show: true,
    sort_order: 0,
    layout: "card",
    navigation_mode: "menu",
    background_type: "default",
    content: {},
    ...overrides,
  } as unknown as Section;
}

const SECTIONS: Section[] = [
  makeSection({ id: "about", label: "About Us", sort_order: 0 }),
  makeSection({ id: "workshops", label: "Workshops", navigation_mode: "page", page_slug: "workshops", sort_order: 1 }),
  makeSection({ id: "venue", label: "Venue", navigation_mode: "page", page_slug: "venue", sort_order: 2 }),
  makeSection({
    id: "tickets",
    type: "metadata",
    label: "Tickets",
    navigation_mode: "external",
    content: { external_url: "tickets.example.com" },
    sort_order: 3,
  } as Partial<Section> & { id: string }),
];

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "My Festival",
    app_mode: true,
    sections: SECTIONS,
    ...overrides,
  } as unknown as Page;
}

function wrap(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe("PublicLanding — app mode", () => {
  it("renders the hero followed by a menu of the site's pages", () => {
    wrap(<PublicLanding page={makePage()} />);
    expect(screen.getByTestId("hero-section")).toBeTruthy();
    const menu = screen.getByRole("navigation", { name: "App menu" });
    const labels = Array.from(menu.querySelectorAll("a")).map((a) => a.textContent);
    expect(labels).toEqual(["Workshops", "Venue", "Tickets"]);
  });

  it("links pages to their routes and external items to a new tab", () => {
    wrap(<PublicLanding page={makePage()} />);
    expect(screen.getByRole("link", { name: "Workshops" })).toHaveAttribute("href", "/workshops");
    const tickets = screen.getByRole("link", { name: "Tickets" });
    expect(tickets).toHaveAttribute("href", "https://tickets.example.com");
    expect(tickets).toHaveAttribute("target", "_blank");
  });

  it("does not render home sections, the bottom CTA or the navbar", () => {
    wrap(<PublicLanding page={makePage({ show_bottom_cta: true, bottom_cta_label: "Join now" } as Partial<Page>)} />);
    expect(screen.queryByTestId("section-renderer-about")).toBeNull();
    expect(screen.queryByText("About Us")).toBeNull();
    expect(screen.queryByText("Join now")).toBeNull();
    expect(document.querySelector("header nav")).toBeNull();
  });

  it("navigates the editor preview to the page on tap", () => {
    const onPreviewNavigate = vi.fn();
    wrap(<PublicLanding page={makePage()} isPreview onPreviewNavigate={onPreviewNavigate} />);
    fireEvent.click(screen.getByRole("link", { name: "Venue" }));
    expect(onPreviewNavigate).toHaveBeenCalledWith("venue");
  });

  it("explains an empty menu in the editor preview only", () => {
    const noPages = makePage({ sections: SECTIONS.slice(0, 1) });
    const { unmount } = wrap(<PublicLanding page={noPages} isPreview onPreviewNavigate={vi.fn()} />);
    expect(screen.getByText(/Add pages in the Pages tab/)).toBeTruthy();
    unmount();

    wrap(<PublicLanding page={noPages} />);
    expect(screen.queryByText(/Add pages in the Pages tab/)).toBeNull();
    expect(screen.queryByRole("navigation", { name: "App menu" })).toBeNull();
  });

  it("renders the regular landing page when app mode is off", () => {
    wrap(<PublicLanding page={makePage({ app_mode: false })} />);
    expect(screen.queryByRole("navigation", { name: "App menu" })).toBeNull();
    expect(screen.getByTestId("section-renderer-about")).toBeTruthy();
  });

  it("drops app-only sections (schedule, teams, session list, page menu) and their titles when app mode is off", () => {
    const appOnly = ["schedule", "teams", "session_list", "page_menu"].map((type, i) =>
      makeSection({ id: `app-${type}`, type, label: `App ${type}`, sort_order: 10 + i } as Partial<Section> & { id: string }));
    wrap(<PublicLanding page={makePage({ app_mode: false, app_teams: true, sections: [...SECTIONS, ...appOnly] } as Partial<Page>)} />);
    expect(screen.getByTestId("section-renderer-about")).toBeTruthy();
    for (const section of appOnly) {
      expect(screen.queryByTestId(`section-renderer-${section.id}`)).toBeNull();
      expect(screen.queryByText(section.label)).toBeNull();
      expect(document.getElementById(`section-${section.id}`)).toBeNull();
    }
  });
});

describe("PublicLanding — app mode look options", () => {
  it("renders glass pills (heading font, caps) when app_menu_style is glass", () => {
    wrap(<PublicLanding page={makePage({ app_menu_style: "glass" } as Partial<Page>)} />);
    const menu = screen.getByRole("navigation", { name: "App menu" });
    expect(menu).toHaveAttribute("data-app-menu-style", "glass");
    const link = screen.getByRole("link", { name: "Workshops" });
    expect(link.className).toContain("uppercase");
    expect(link.style.fontFamily).toBe("var(--font-heading)");
  });

  it("puts menu and compact footer inside a full-screen overlay home", () => {
    wrap(
      <PublicLanding
        page={makePage({
          app_home_layout: "overlay",
          hero_image: "https://cdn.example/bg.jpg",
          hero_image_alt: "Couples dancing on a stage",
          social_links: [{ platform: "whatsapp", url: "https://chat.whatsapp.com/x" }],
        } as Partial<Page>)}
      />,
    );
    const overlay = document.querySelector("[data-app-home='overlay']");
    expect(overlay).not.toBeNull();
    expect(screen.getByRole("img", { name: "Couples dancing on a stage" })).toBeInTheDocument();
    expect(overlay?.querySelector("[data-app-menu]")).not.toBeNull();
    expect(overlay?.querySelector("[data-app-footer]")).not.toBeNull();
    // Badge is just the SDC logo (no "Powered by" text — it doesn't fit the compact bar).
    expect(screen.getByRole("link", { name: "Social Dance Central" })).toHaveAttribute("href", "https://socialdancecentral.com/");
    expect(screen.queryByText("Powered by")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "WhatsApp group" })).toHaveAttribute("href", "https://chat.whatsapp.com/x");
    // The compact footer replaces the full one.
    expect(document.querySelectorAll("footer")).toHaveLength(1);
  });

  it("adds an email button (mailto, same tab) to the compact footer", () => {
    wrap(
      <PublicLanding
        page={makePage({
          social_links: [
            { platform: "instagram", url: "https://instagram.com/x" },
            { platform: "email", url: "info@example.com" },
          ],
        } as Partial<Page>)}
      />,
    );
    const email = screen.getByRole("link", { name: "Email" });
    expect(email).toHaveAttribute("href", "mailto:info@example.com");
    expect(email).not.toHaveAttribute("target");
    expect(screen.getByRole("link", { name: "Instagram" })).toHaveAttribute("target", "_blank");
  });

  describe("Teams & scores scoreboard", () => {
    const schedule = makeSection({
      id: "sched",
      type: "schedule",
      show: false,
      content: {
        teams: [
          { id: "a", name: "Eledancers", color: "#21B7B7", points: 10, background: "https://cdn.test/ele-bg.webp" },
          { id: "b", name: "Piroufae", color: "#1FAF7B", points: 25 },
          { id: "c", name: "Spinvokers", color: "#E040FB" },
        ],
      },
    } as Partial<Section> & { id: string });
    const withSchedule = (overrides: Partial<Page>) => makePage({ sections: [...SECTIONS, schedule], ...overrides } as Partial<Page>);

    it("puts the teams on a podium above the menu: 1st centre, 2nd left, 3rd right", () => {
      wrap(<PublicLanding page={withSchedule({ app_teams: true } as Partial<Page>)} />);
      const board = document.querySelector("[data-app-scoreboard]");
      expect(board).not.toBeNull();
      // DOM (and screen-reader) order is the ranking…
      const cards = [...board!.querySelectorAll<HTMLElement>("[data-team]")];
      expect(cards.map((c) => c.getAttribute("data-team"))).toEqual(["b", "a", "c"]);
      expect(cards[0]).toHaveTextContent("Rank 1Piroufae25Points");
      expect(cards[2]).toHaveTextContent("Rank 3Spinvokers0Points");
      // …and CSS order lays it out as a podium.
      const visual = [...cards].sort((x, y) => Number(x.style.order) - Number(y.style.order));
      expect(visual.map((c) => c.getAttribute("data-rank"))).toEqual(["2", "1", "3"]);
      // Equal cards; each shows its team's background artwork when it has one.
      expect(new Set(cards.map((c) => c.className)).size).toBe(1);
      const ele = cards.find((c) => c.getAttribute("data-team") === "a")!;
      expect(ele.querySelector<HTMLElement>("img[src*='ele-bg.webp']")).not.toBeNull();
      // Before the menu in document order.
      const menu = document.querySelector("[data-app-menu]")!;
      expect(board!.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("shows the competition logo under the cards, alt text falling back to the tagline", () => {
      const withLogo = makeSection({
        ...schedule,
        content: { ...(schedule.content as object), competition_logo: "https://cdn.test/neon-reign.png" },
      } as Partial<Section> & { id: string });
      wrap(
        <PublicLanding
          page={makePage({ sections: [...SECTIONS, withLogo], app_teams: true, tagline: "<p>The Neon Reign of Rhythm</p>" } as Partial<Page>)}
        />,
      );
      const board = document.querySelector("[data-app-scoreboard]")!;
      const logo = document.querySelector<HTMLImageElement>("[data-competition-logo]");
      expect(logo).not.toBeNull();
      expect(logo!.getAttribute("src")).toContain("neon-reign.png");
      expect(logo).toHaveAttribute("alt", "The Neon Reign of Rhythm");
      // Right after the team cards, before the menu.
      expect(board.nextElementSibling).toBe(logo!.closest("[data-app-highlight]"));
      const menu = document.querySelector("[data-app-menu]")!;
      expect(logo!.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("has no competition logo unless one is set", () => {
      wrap(<PublicLanding page={withSchedule({ app_teams: true } as Partial<Page>)} />);
      expect(document.querySelector("[data-competition-logo]")).toBeNull();
    });

    describe("Highlight section", () => {
      const withTeamsLogo = makeSection({
        ...schedule,
        content: { ...(schedule.content as object), competition_logo: "https://cdn.test/old-logo.png" },
      } as Partial<Section> & { id: string });
      const highlight = (content: Record<string, unknown>, extra: Partial<Section> = {}) =>
        makeSection({ id: "hl", type: "app_highlight", label: "Highlight", sort_order: 5, content, ...extra } as Partial<Section> & { id: string });
      const tickets = { id: "b1", name: "Tickets 2027", label: "Get your 2027 pass", link_type: "url", link: "https://tickets.example.com/2027" };

      it("replaces the Teams logo with its own logo while no button is on", () => {
        wrap(
          <PublicLanding
            page={makePage({ sections: [...SECTIONS, withTeamsLogo, highlight({ logo: "https://cdn.test/new-logo.png", logo_alt: "BB", buttons: [tickets] })], app_teams: true } as Partial<Page>)}
          />,
        );
        const logos = document.querySelectorAll<HTMLImageElement>("[data-competition-logo]");
        expect(logos).toHaveLength(1);
        expect(logos[0]!.getAttribute("src")).toContain("new-logo.png");
        expect(logos[0]).toHaveAttribute("alt", "BB");
        expect(screen.queryByRole("link", { name: "Get your 2027 pass" })).toBeNull();
        // Pulled out of the section flow: the home renders no section body.
        expect(screen.queryByTestId("section-renderer-hl")).toBeNull();
      });

      it("shows the switched-on button instead of the logo, linking to its target", () => {
        wrap(
          <PublicLanding
            page={makePage({ sections: [...SECTIONS, withTeamsLogo, highlight({ logo: "https://cdn.test/new-logo.png", active: "b1", buttons: [tickets] })], app_teams: true } as Partial<Page>)}
          />,
        );
        expect(document.querySelector("[data-competition-logo]")).toBeNull();
        const link = screen.getByRole("link", { name: "Get your 2027 pass" });
        expect(link).toHaveAttribute("href", "https://tickets.example.com/2027");
        expect(link.closest("[data-app-highlight]")).toHaveAttribute("data-app-highlight", "button");
      });

      it("stacks two switched-on buttons one above the other, before the menu", () => {
        const poll = { id: "b2", name: "Poll", label: "Vote now", link_type: "url", link: "https://vote.example.com" };
        wrap(
          <PublicLanding
            page={makePage({ sections: [...SECTIONS, withTeamsLogo, highlight({ active: ["b2", "b1"], buttons: [tickets, poll] })], app_teams: true } as Partial<Page>)}
          />,
        );
        const first = screen.getByRole("link", { name: "Get your 2027 pass" });
        const second = screen.getByRole("link", { name: "Vote now" });
        // One column (list order), in the page flow: the menu comes after both.
        expect(first.parentElement).toBe(second.parentElement);
        expect(first.parentElement).toHaveClass("grid");
        expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        const menu = document.querySelector("[data-app-menu]")!;
        expect(second.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      });

      it("shows without Teams & scores, under the hero", () => {
        wrap(
          <PublicLanding
            page={makePage({ sections: [...SECTIONS, highlight({ active: "b1", buttons: [tickets] })] } as Partial<Page>)}
          />,
        );
        expect(document.querySelector("[data-app-scoreboard]")).toBeNull();
        expect(screen.getByRole("link", { name: "Get your 2027 pass" })).toBeInTheDocument();
      });

      it("is ignored while hidden", () => {
        wrap(
          <PublicLanding
            page={makePage({ sections: [...SECTIONS, highlight({ active: "b1", buttons: [tickets] }, { show: false })] } as Partial<Page>)}
          />,
        );
        expect(document.querySelector("[data-app-highlight]")).toBeNull();
      });
    });

    it("sits right under the hero in the overlay home, outside the bottom-pinned menu", () => {
      wrap(
        <PublicLanding
          page={withSchedule({ app_teams: true, app_home_layout: "overlay", hero_image: "https://cdn.example/bg.jpg" } as Partial<Page>)}
        />,
      );
      const board = document.querySelector("[data-app-scoreboard]")!;
      expect(board.previousElementSibling).toBe(screen.getByTestId("hero-section"));
      const menu = document.querySelector("[data-app-menu]")!;
      expect(board.contains(menu)).toBe(false);
      expect(menu.closest(".mt-auto")).not.toBeNull();
      expect(board.closest(".mt-auto")).toBeNull();
    });

    it("keeps the menu under the highlight in a web browser (no empty band), pinned only in the installed app", () => {
      wrap(
        <PublicLanding
          page={withSchedule({ app_teams: true, app_home_layout: "overlay", hero_image: "https://cdn.example/bg.jpg" } as Partial<Page>)}
        />,
      );
      const pinned = document.querySelector("[data-app-menu]")!.closest(".mt-auto")!;
      // The bottom push is undone in a browser tab…
      expect(pinned.className).toContain("[@media(display-mode:browser)]:mt-2");
      // …and a browser-only spacer below the menu takes the leftover height instead.
      const spacer = document.querySelector("[data-app-web-spacer]")!;
      expect(spacer.previousElementSibling).toBe(pinned);
      expect(spacer.className).toMatch(/^hidden .*\[@media\(display-mode:browser\)\]:flex-1/);
    });

    it("is hidden while Teams & scores is off", () => {
      wrap(<PublicLanding page={withSchedule({})} />);
      expect(document.querySelector("[data-app-scoreboard]")).toBeNull();
    });
  });

  it("uses the full footer when app_footer_style is full", () => {
    wrap(<PublicLanding page={makePage({ app_footer_style: "full" } as Partial<Page>)} />);
    expect(document.querySelector("[data-app-footer]")).toBeNull();
    expect(document.querySelector("footer")).not.toBeNull();
  });

  describe("notifications bell in the editor preview", () => {
    const withNotifications = (over: Partial<Page> = {}) => makePage({
      app_notifications: true,
      app_backend_url: "https://abcdefghijklmnopqrst.supabase.co",
      app_backend_anon_key: "sb_publishable_x",
      app_push_public_key: "B" + "A".repeat(86),
      social_links: [{ platform: "instagram", url: "https://instagram.com/x" }],
      ...over,
    } as Partial<Page>);

    it("draws a still bell in the compact footer's icon row", async () => {
      wrap(<PublicLanding page={withNotifications()} isPreview />);
      const bell = await screen.findByRole("button", { name: "Announcements" });
      expect(document.querySelector("[data-app-footer]")).toContainElement(bell);
      // Off, told by the icon; the preview bell opens nothing (the plugin never runs there).
      expect(bell).toHaveAttribute("data-push-on", "false");
      expect(bell).not.toHaveAttribute("aria-expanded");
      // Preview only: no first-visit prompt.
      expect(screen.queryByText("Stay updated!")).toBeNull();
    });

    it("draws nothing while the plugin is not live (no backend)", () => {
      wrap(<PublicLanding page={withNotifications({ app_backend_url: "" })} isPreview />);
      expect(screen.queryByRole("button", { name: "Announcements" })).toBeNull();
    });
  });
});
