/**
 * AdvancedPanel accessibility tests (§10 rules 1, 3, 5, 10).
 *
 * AdvancedPanel is the heaviest swept panel: nine <PanelGroup>s (several with
 * a header <Switch> toggle, per PanelGroup's "toggle does NOT open the group"
 * contract — rule 5) plus a destructive-action <AlertDialog>. External deps
 * (Supabase, sonner, MediaMigrationSection, fetch) are mocked exactly as in
 * AdvancedPanel.test.tsx.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import { AdvancedPanel } from "../AdvancedPanel";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

vi.mock("@/lib/supabase/queries", () => ({
  getPageOwnerEmail: vi.fn().mockResolvedValue("owner@example.com"),
  transferPageOwnership: vi.fn().mockResolvedValue({ status: "ok", email: "new@example.com", user_id: "uid-2" }),
  saveBlogPost: vi.fn().mockResolvedValue(true),
  listCollaborators: vi.fn().mockResolvedValue([]),
  addCollaborator: vi.fn().mockResolvedValue({ status: "ok" }),
  removeCollaborator: vi.fn().mockResolvedValue(true),
  updateCollaboratorRole: vi.fn().mockResolvedValue(true),
  getPageGithubRepository: vi.fn().mockResolvedValue(""),
  stagePageGithubRepository: vi.fn().mockReturnValue(true),
  flushPageGithubRepository: vi.fn().mockResolvedValue(undefined),
  reloadPageGithubRepository: vi.fn().mockResolvedValue(""),
  revertPageGithubRepository: vi.fn().mockResolvedValue(""),
}));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => ({
    auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) },
  }),
}));

vi.mock("@/lib/full-page-transfer", () => ({
  convertFullPage: vi.fn().mockReturnValue({ updates: {}, sectionCount: 0, warnings: [], blogPosts: [] }),
  exportFullPageToJson: vi.fn().mockReturnValue("{}"),
}));

vi.mock("../MediaMigrationSection", () => ({
  MediaMigrationSection: () => <div data-testid="media-migration" />,
}));

vi.mock("@/hooks/public/use-effective-colors", () => ({
  useEffectiveColors: () => ({ text: "#374151", primary: "#3B82F6", heading: "#111827", gradientEnd: "#8B5CF6" }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

const mockFetch = vi.fn().mockResolvedValue({ ok: false });
vi.stubGlobal("fetch", mockFetch);

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Test Page",
    sections: [],
    cookie_consent_enabled: true,
    ...overrides,
  } as unknown as Page;
}

function renderPanel(page: Page = makePage()) {
  const storeApi = { getState: () => ({ updatePage: vi.fn(), setBlogPosts: vi.fn() }) } as unknown as EditorStoreApi;
  return render(<AdvancedPanel page={page} updatePage={vi.fn()} storeApi={storeApi} />);
}

async function openGroup(title: string): Promise<void> {
  await userEvent.click(screen.getByText(title));
}

describe("AdvancedPanel accessibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({ ok: false });
    localStorage.clear();
  });

  it("has no axe violations fully collapsed (group headers + header switches)", async () => {
    const { container } = renderPanel();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations with the Cookie Consent group open (header switch + FieldRows)", async () => {
    const { container } = renderPanel();
    await openGroup("Cookie Consent");
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations with the Google tags group open (nested conditional FieldRow)", async () => {
    const { container } = renderPanel(makePage({ google_ads_id: "AW-12345" }));
    await openGroup("Google tags");
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations with the Ownership group open (AlertDialog trigger)", async () => {
    const { container } = renderPanel();
    await openGroup("Ownership");
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations with the Colour maintenance (danger) group open", async () => {
    const { container } = renderPanel();
    await openGroup("Colour maintenance");
    expect(await axe(container)).toHaveNoViolations();
  });

  describe("header switches (§10 rule 10 — labels)", () => {
    it("every PanelGroup header switch has its own accessible name distinct from a bare 'switch'", () => {
      renderPanel();
      for (const name of ["Enable cookie banner", "Enable PostHog", "Enable Meta Pixel", "Enable Google tags"]) {
        expect(screen.getByRole("switch", { name })).toBeInTheDocument();
      }
    });

    it("clicking a header switch does not open its group's body (toggle vs. disclosure are independent)", async () => {
      const user = userEvent.setup();
      renderPanel();
      const cookieHeader = screen.getByText("Cookie Consent").closest("button")!;
      expect(cookieHeader).toHaveAttribute("aria-expanded", "false");
      await user.click(screen.getByRole("switch", { name: "Enable cookie banner" }));
      expect(cookieHeader).toHaveAttribute("aria-expanded", "false");
    });
  });

  describe("accordion semantics (§10 rule 5)", () => {
    it("every group header exposes aria-expanded + aria-controls", () => {
      renderPanel();
      const titles = ["Import", "Ownership", "GitHub", "Cookie Consent", "PostHog", "Meta Pixel", "Google tags", "Media", "Colour maintenance"];
      for (const title of titles) {
        const header = screen.getByText(title).closest("button")!;
        expect(header).toHaveAttribute("aria-expanded");
        expect(header).toHaveAttribute("aria-controls");
      }
    });
  });
});
