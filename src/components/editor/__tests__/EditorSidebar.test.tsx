/**
 * EditorSidebar tests.
 *
 * Strategy: mock ALL heavy panel children as testid stubs to avoid
 * supabase/RTE/upload side-effects. Wrap in EditorLanguageProvider.
 * Assert tab switching renders the correct stub.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EditorSidebar } from "../EditorSidebar";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import { useUIStore, useAuthStore } from "@/store";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("../panels/BlogPanel", () => ({
  BlogPanel: () => <div data-testid="blog-panel" />,
}));

vi.mock("../panels/SettingsPanel", () => ({
  SettingsPanel: () => <div data-testid="settings-panel" />,
}));

vi.mock("../panels/AdvancedPanel", () => ({
  AdvancedPanel: () => <div data-testid="advanced-panel" />,
}));

vi.mock("../panels/ContentPanel", () => ({
  HeroMainFields: () => <div data-testid="hero-main-fields" />,
  HeroLayoutFields: () => <div data-testid="hero-layout-fields" />,
  HeroMediaFields: () => <div data-testid="hero-media-fields" />,
}));

vi.mock("../panels/CTAPanel", () => ({
  CTAPanel: () => <div data-testid="cta-panel" />,
}));

vi.mock("../panels/SocialLinksEditor", () => ({
  SocialLinksEditor: () => <div data-testid="social-links-editor" />,
}));

vi.mock("../panels/FooterLinksEditor", () => ({
  FooterLinksEditor: () => <div data-testid="footer-links-editor" />,
}));

vi.mock("../panels/FooterInfoEditor", () => ({
  FooterInfoEditor: () => <div data-testid="footer-info-editor" />,
}));

vi.mock("../panels/SectionsPanel", () => ({
  SectionsPanel: () => <div data-testid="sections-panel" />,
}));

vi.mock("../panels/DesignPanel", () => ({
  DesignPanel: () => <div data-testid="design-panel" />,
}));

vi.mock("../panels/notifications/NotificationsPanel", () => ({
  NotificationsPanel: () => <div data-testid="notifications-panel" />,
}));

vi.mock("../panels/SEOPanel", () => ({
  SEOPanel: () => <div data-testid="seo-panel" />,
}));

// ── Helpers ────────────────────────────────────────────────────────────────

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Test Page",
    sections: [],
    default_language: "en",
    enabled_languages: ["en"],
    ...overrides,
  } as unknown as Page;
}

function makeStore(updatePage = vi.fn()): EditorStoreApi {
  return {
    getState: () => ({ updatePage }),
  } as unknown as EditorStoreApi;
}

function renderSidebar(page: Page | null = makePage(), extraProps: Record<string, unknown> = {}) {
  const storeApi = makeStore();
  render(
    <EditorLanguageProvider defaultLanguage="en">
      <EditorSidebar page={page} storeApi={storeApi} onPublish={vi.fn()} isPublishing={false} {...extraProps} />
    </EditorLanguageProvider>,
  );
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("EditorSidebar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useUIStore.setState({ activeTab: "content" });
    useAuthStore.setState({ isAdmin: false });
  });

  describe("app mode", () => {
    it("replaces the Blog tab with a Schedule tab", () => {
      renderSidebar(makePage({ app_mode: true }));
      expect(screen.getByRole("tab", { name: "Schedule" })).toBeInTheDocument();
      expect(screen.queryByRole("tab", { name: "Blog" })).not.toBeInTheDocument();
    });

    it("keeps the Blog tab (and no Schedule tab) for regular websites", () => {
      renderSidebar(makePage());
      expect(screen.getByRole("tab", { name: "Blog" })).toBeInTheDocument();
      expect(screen.queryByRole("tab", { name: "Schedule" })).not.toBeInTheDocument();
    });

    it("lands on the Schedule panel when the persisted tab was Blog", () => {
      useUIStore.setState({ activeTab: "blog" });
      renderSidebar(makePage({ app_mode: true }));
      expect(screen.getByRole("tab", { name: "Schedule" })).toHaveAttribute("aria-selected", "true");
      expect(screen.queryByTestId("blog-panel")).not.toBeInTheDocument();
      expect(screen.getByText("No schedule yet")).toBeInTheDocument();
    });

    it("adds a Notifications tab right after Schedule in app mode only", () => {
      renderSidebar(makePage({ app_mode: true }));
      const names = screen.getAllByRole("tab").map((tab) => tab.textContent);
      expect(names.indexOf("Notifications")).toBe(names.indexOf("Schedule") + 1);
    });

    it("shows a loading pulse, not \"No page loaded\", while the Notifications panel loads", async () => {
      useUIStore.setState({ activeTab: "notifications" });
      renderSidebar(makePage({ app_mode: true }));
      expect(screen.getByRole("status", { name: "Loading…" })).toBeInTheDocument();
      expect(screen.queryByText("No page loaded")).not.toBeInTheDocument();
      expect(await screen.findByTestId("notifications-panel")).toBeInTheDocument();
    });

    it("falls back to Personalise when app mode is off but Notifications was persisted", () => {
      useUIStore.setState({ activeTab: "notifications" });
      renderSidebar(makePage());
      expect(screen.queryByRole("tab", { name: "Notifications" })).not.toBeInTheDocument();
      expect(screen.getByRole("tab", { name: "Personalise" })).toHaveAttribute("aria-selected", "true");
    });

    it("falls back to the Blog panel when app mode is off but Schedule was persisted", () => {
      useUIStore.setState({ activeTab: "schedule" });
      renderSidebar(makePage());
      expect(screen.getByTestId("blog-panel")).toBeInTheDocument();
    });
  });

  describe("tab list", () => {
    it("renders Personalise tab", () => {
      renderSidebar();
      expect(screen.getByRole("tab", { name: "Personalise" })).toBeInTheDocument();
    });

    it("renders the Footer group inside the Personalise tab", () => {
      renderSidebar();
      // Personalise is a PanelList of collapsible groups; assert the group header
      // (the Footer body only mounts when its group is expanded).
      expect(screen.getByText("Footer")).toBeInTheDocument();
    });

    it("renders Sections tab", () => {
      renderSidebar();
      expect(screen.getByRole("tab", { name: "Sections" })).toBeInTheDocument();
    });

    it("renders Blog tab", () => {
      renderSidebar();
      expect(screen.getByRole("tab", { name: "Blog" })).toBeInTheDocument();
    });

    it("renders Branding tab", () => {
      renderSidebar();
      expect(screen.getByRole("tab", { name: "Branding" })).toBeInTheDocument();
    });

    it("renders Settings tab", () => {
      renderSidebar();
      expect(screen.getByRole("tab", { name: "Settings" })).toBeInTheDocument();
    });

    it("does not render Advanced tab when isAdmin is false", () => {
      renderSidebar();
      expect(screen.queryByRole("tab", { name: "Admin" })).not.toBeInTheDocument();
    });

    it("renders Advanced tab when isAdmin is true", () => {
      useAuthStore.setState({ isAdmin: true });
      renderSidebar();
      expect(screen.getByRole("tab", { name: "Admin" })).toBeInTheDocument();
    });
  });

  describe("tab switching", () => {
    it("shows the Main hero section group on the Content tab (default)", () => {
      renderSidebar();
      expect(screen.getByText("Main hero section")).toBeInTheDocument();
    });

    it("shows SectionsPanel stub when Sections tab is clicked", async () => {
      const user = userEvent.setup();
      renderSidebar();
      await user.click(screen.getByRole("tab", { name: "Sections" }));
      expect(screen.getByTestId("sections-panel")).toBeInTheDocument();
    });

    it("shows BlogPanel stub when Blog tab is clicked", async () => {
      const user = userEvent.setup();
      renderSidebar();
      await user.click(screen.getByRole("tab", { name: "Blog" }));
      expect(screen.getByTestId("blog-panel")).toBeInTheDocument();
    });

    it("shows DesignPanel stub when Branding tab is clicked", async () => {
      const user = userEvent.setup();
      renderSidebar();
      await user.click(screen.getByRole("tab", { name: "Branding" }));
      expect(screen.getByTestId("design-panel")).toBeInTheDocument();
    });

    it("shows SEOPanel stub when Analytics tab is clicked", async () => {
      const user = userEvent.setup();
      renderSidebar();
      await user.click(screen.getByRole("tab", { name: "Analytics" }));
      expect(screen.getByTestId("seo-panel")).toBeInTheDocument();
    });

    it("shows SettingsPanel stub when Settings tab is clicked", async () => {
      const user = userEvent.setup();
      renderSidebar();
      await user.click(screen.getByRole("tab", { name: "Settings" }));
      expect(screen.getByTestId("settings-panel")).toBeInTheDocument();
    });

    it("shows AdvancedPanel stub when Advanced tab is clicked (admin only)", async () => {
      useAuthStore.setState({ isAdmin: true });
      const user = userEvent.setup();
      renderSidebar();
      await user.click(screen.getByRole("tab", { name: "Admin" }));
      expect(screen.getByTestId("advanced-panel")).toBeInTheDocument();
    });
  });

  describe("null page (no page loaded)", () => {
    it("renders placeholder when page is null and Personalise tab active", () => {
      renderSidebar(null);
      // EmptyState: title + a description naming the panel.
      expect(screen.getByText("No page loaded")).toBeInTheDocument();
      expect(
        screen.getByText(/edit its personalise/i),
      ).toBeInTheDocument();
    });

    it("renders placeholder when page is null and Sections tab clicked", async () => {
      const user = userEvent.setup();
      renderSidebar(null);
      await user.click(screen.getByRole("tab", { name: "Sections" }));
      expect(screen.getByText(/edit its sections/i)).toBeInTheDocument();
    });
  });

  describe("editing-language chip (filter row — board 30a)", () => {
    it("shows no language chip when the page has a single language", () => {
      renderSidebar(makePage({ enabled_languages: ["en"] }));
      expect(
        screen.queryByRole("button", { name: /editing language/i }),
      ).not.toBeInTheDocument();
    });

    it("shows the editing-language chip in the filter row when 2+ languages are enabled", () => {
      renderSidebar(makePage({ enabled_languages: ["en", "es"] }));
      expect(
        screen.getByRole("button", { name: /editing language/i }),
      ).toBeInTheDocument();
    });
  });

  describe("personalise tab sub-panels", () => {
    it("renders the Social links group in Personalise tab", () => {
      renderSidebar();
      expect(screen.getByText("Social links")).toBeInTheDocument();
    });

    it("renders the Call to action group in Personalise tab", () => {
      renderSidebar();
      expect(screen.getByText("Call to action")).toBeInTheDocument();
    });
  });

  describe("tab row end slot", () => {
    it("renders tabRowEnd beside the tab strip, outside the tab list", () => {
      renderSidebar(makePage(), { tabRowEnd: <button type="button">Close drawer</button> });
      const close = screen.getByRole("button", { name: "Close drawer" });
      expect(screen.getByRole("tablist")).not.toContainElement(close);
    });
  });
});
