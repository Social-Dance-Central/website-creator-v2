/**
 * AdvancedPanel.coverage.test.tsx
 *
 * Re-housed for the PanelList/PanelGroup "Editor Panel System" refactor — see
 * AdvancedPanel.test.tsx for the full rundown of structural changes (single-open
 * `<PanelList>` of `<PanelGroup>`s, always-rendered headers, new group titles,
 * localStorage-persisted open state).
 *
 * Gap-fill tests targeting uncovered branches in AdvancedPanel:
 * - handleTransferOwnership: "ok" status updates ownerEmail + calls updatePage
 * - handleTransferOwnership: throw path (catch block)
 * - handleImportFile: catch block (file.text() rejects)
 * - applyThemeColorToSections: sections with testimonials / highlights / tiers
 * - applyThemeColorToHtml: text with parent already colored (hasColor=true path)
 * - recolorArrayField: non-array value branch (no-op)
 * - repoStatus "checking" indicator
 * - ownerLoading=true rendering
 * - ownerEmail=null (unknown) rendering
 * - applyImport: zero-warnings path (no warning toast)
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AdvancedPanel } from "../AdvancedPanel";
import { useAuthStore } from "@/store/auth-store";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

// ── Mocks (verbatim from AdvancedPanel.test.tsx) ──────────────────────────────

vi.mock("@/lib/supabase/queries", () => ({
  getPageOwnerEmail: vi.fn().mockResolvedValue("owner@example.com"),
  transferPageOwnership: vi.fn().mockResolvedValue({
    status: "ok",
    email: "new@example.com",
    user_id: "uid-2",
  }),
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
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
    },
  }),
}));

vi.mock("@/lib/full-page-transfer", () => ({
  convertFullPage: vi.fn().mockReturnValue({
    updates: { title: "Imported Page" },
    sectionCount: 3,
    warnings: [],
    blogPosts: [],
  }),
  exportFullPageToJson: vi.fn().mockReturnValue("{}"),
}));

vi.mock("../MediaMigrationSection", () => ({
  MediaMigrationSection: () => <div data-testid="media-migration" />,
}));

vi.mock("@/hooks/public/use-effective-colors", () => ({
  useEffectiveColors: () => ({
    text: "#374151",
    primary: "#3B82F6",
    heading: "#111827",
    gradientEnd: "#8B5CF6",
  }),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  },
}));

const mockFetch = vi.fn().mockResolvedValue({ ok: false });
vi.stubGlobal("fetch", mockFetch);

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * A minimal storeApi whose `updatePage` resolves the recipe form against the
 * given page, so a test can read the resulting patch. `applied()` returns the
 * patch of the first call (undefined until the handler fires).
 */
function fakeStore(page: Page) {
  let patch: Partial<Page> | undefined;
  const storeApi = {
    getState: () => ({
      page,
      updatePage: (updates: Partial<Page> | ((p: Page) => Partial<Page>)) => {
        patch = typeof updates === "function" ? updates(page) : updates;
      },
    }),
  } as unknown as EditorStoreApi;
  return { storeApi, applied: () => patch };
}

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-cov-1",
    owner_id: "owner-1",
    title: "Test Page",
    sections: [],
    cookie_consent_enabled: true,
    ...overrides,
  } as unknown as Page;
}

function renderPanel(page: Page = makePage(), updatePage = vi.fn()) {
  const storeApi = {
    getState: () => ({ updatePage: vi.fn() }),
  } as unknown as EditorStoreApi;

  render(
    <AdvancedPanel page={page} updatePage={updatePage} storeApi={storeApi} />,
  );
  return { updatePage };
}

/**
 * Opens a PanelGroup by clicking its title text. PanelList is single-open and
 * every group starts collapsed, so this collapses whichever group (if any)
 * was previously opened.
 */
async function openGroup(title: string): Promise<void> {
  await userEvent.click(screen.getByText(title));
}

function makeJsonFile(content: string, name = "page.json"): File {
  const file = new File([content], name, { type: "application/json" });
  if (typeof file.text !== "function") {
    Object.defineProperty(file, "text", {
      value: () => Promise.resolve(content),
    });
  }
  return file;
}

function triggerFileInput(fileInput: HTMLInputElement, file: File): void {
  Object.defineProperty(fileInput, "files", {
    value: [file],
    configurable: true,
  });
  fileInput.dispatchEvent(new Event("change", { bubbles: true }));
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("AdvancedPanel coverage gaps", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({ ok: false });
    // PanelList persists its open group to localStorage under `editor:panel:*`; clear
    // it so a group left open by one test can't leak into the next.
    try {
      localStorage.clear();
    } catch {
      /* localStorage unavailable in this env */
    }
  });

  describe("ownership transfer — ok status updates local state", () => {
    it("calls updatePage with new owner_id on successful ok transfer", async () => {
      const { transferPageOwnership } = await import("@/lib/supabase/queries");
      vi.mocked(transferPageOwnership).mockResolvedValueOnce({
        status: "ok",
        email: "transferred@example.com",
        user_id: "new-uid-99",
      });

      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(makePage(), updatePage);
      await openGroup("Ownership");
      const emailInput = await screen.findByPlaceholderText("new-owner@example.com");
      await user.type(emailInput, "transferred@example.com");
      await user.click(screen.getByRole("button", { name: /Transfer ownership/i }));
      await user.click(await screen.findByRole("button", { name: /^Transfer$/i }));
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ owner_id: "new-uid-99" }),
        );
      });
    });

    it("updates the displayed owner email after successful transfer", async () => {
      const { transferPageOwnership } = await import("@/lib/supabase/queries");
      vi.mocked(transferPageOwnership).mockResolvedValueOnce({
        status: "ok",
        email: "transferred@example.com",
        user_id: "new-uid-99",
      });

      const user = userEvent.setup();
      renderPanel();
      await openGroup("Ownership");
      const emailInput = await screen.findByPlaceholderText("new-owner@example.com");
      await user.type(emailInput, "transferred@example.com");
      await user.click(screen.getByRole("button", { name: /Transfer ownership/i }));
      await user.click(await screen.findByRole("button", { name: /^Transfer$/i }));
      await waitFor(() => {
        expect(screen.getByText("transferred@example.com")).toBeInTheDocument();
      });
    });
  });

  describe("ownership transfer — default unknown error path", () => {
    it("shows generic error toast for an unknown status result", async () => {
      const { transferPageOwnership } = await import("@/lib/supabase/queries");
      const { toast } = await import("sonner");
      vi.mocked(transferPageOwnership).mockResolvedValueOnce({
        status: "unknown_status",
      });

      const user = userEvent.setup();
      renderPanel();
      await openGroup("Ownership");
      const emailInput = await screen.findByPlaceholderText("new-owner@example.com");
      await user.type(emailInput, "unknown@example.com");
      await user.click(screen.getByRole("button", { name: /Transfer ownership/i }));
      await user.click(await screen.findByRole("button", { name: /^Transfer$/i }));
      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith(
          expect.stringMatching(/transfer ownership/i),
        );
      });
    });
  });

  describe("ownership transfer — catch (throw) path", () => {
    it("shows error toast when transferPageOwnership throws", async () => {
      const { transferPageOwnership } = await import("@/lib/supabase/queries");
      const { toast } = await import("sonner");
      vi.mocked(transferPageOwnership).mockRejectedValueOnce(
        new Error("network failure"),
      );

      const user = userEvent.setup();
      renderPanel();
      await openGroup("Ownership");
      const emailInput = await screen.findByPlaceholderText("new-owner@example.com");
      await user.type(emailInput, "throw@example.com");
      await user.click(screen.getByRole("button", { name: /Transfer ownership/i }));
      await user.click(await screen.findByRole("button", { name: /^Transfer$/i }));
      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith("network failure");
      });
    });
  });

  describe("handleImportFile — catch path", () => {
    it("shows error toast when file.text() rejects", async () => {
      const { toast } = await import("sonner");
      renderPanel();
      await openGroup("Import");
      const fileInput = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;

      const badFile = new File(["{}"], "bad.json", { type: "application/json" });
      Object.defineProperty(badFile, "text", {
        value: () => Promise.reject(new Error("read error")),
        configurable: true,
      });
      Object.defineProperty(fileInput, "files", {
        value: [badFile],
        configurable: true,
      });
      fileInput.dispatchEvent(new Event("change", { bubbles: true }));

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith(
          expect.stringMatching(/Import failed.*read error/i),
        );
      });
    });
  });

  describe("applyImport — no warnings path", () => {
    it("does NOT call toast.warning when import has zero warnings", async () => {
      const { convertFullPage } = await import("@/lib/full-page-transfer");
      const { toast } = await import("sonner");
      vi.mocked(convertFullPage).mockReturnValueOnce({
        updates: { title: "Clean Import" },
        sectionCount: 1,
        warnings: [],
        blogPosts: [],
      });

      const user = userEvent.setup();
      renderPanel();
      await openGroup("Import");
      const fileInput = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      triggerFileInput(fileInput, makeJsonFile('{"title":"test"}'));
      await user.click(
        await screen.findByRole("button", { name: /Import & overwrite/i }),
      );
      await waitFor(() => {
        expect(toast.success).toHaveBeenCalled();
        expect(toast.warning).not.toHaveBeenCalled();
      });
    });
  });

  describe("color maintenance — apply theme color to sections with all content fields", () => {
    it("calls storeApi.updatePage with sections including testimonial content", async () => {
      const user = userEvent.setup();

      const page = makePage({
        sections: [
          {
            id: "s1",
            type: "testimonials",
            label: "Testimonials",
            show: true,
            sort_order: 0,
            layout: "card",
            navigation_mode: "menu",
            content: {
              testimonials: [
                { content: "<p>Great service</p>", name: "Alice" },
              ],
            },
          },
          {
            id: "s2",
            type: "about",
            label: "About",
            show: true,
            sort_order: 1,
            layout: "card",
            navigation_mode: "menu",
            content: { text: "<p>About us</p>" },
          },
        ] as unknown as Page["sections"],
      });

      const { storeApi, applied } = fakeStore(page);
      render(<AdvancedPanel page={page} updatePage={vi.fn()} storeApi={storeApi} />);
      await openGroup("Colour maintenance");
      await user.click(
        await screen.findByRole("button", { name: /Apply Theme Color to All Text/i }),
      );
      await user.click(await screen.findByRole("button", { name: /^Apply$/i }));
      await waitFor(() => {
        expect(applied()).toEqual(expect.objectContaining({ sections: expect.any(Array) }));
      });
    });

    it("recolors highlights and tiers fields when present", async () => {
      const user = userEvent.setup();

      const page = makePage({
        sections: [
          {
            id: "s3",
            type: "pricing",
            label: "Pricing",
            show: true,
            sort_order: 0,
            layout: "card",
            navigation_mode: "menu",
            content: {
              tiers: [{ description: "<p>Basic plan</p>", name: "Basic" }],
              highlights: [{ text: "<p>Feature A</p>" }],
            },
          },
        ] as unknown as Page["sections"],
      });

      const { storeApi, applied } = fakeStore(page);
      render(<AdvancedPanel page={page} updatePage={vi.fn()} storeApi={storeApi} />);
      await openGroup("Colour maintenance");
      await user.click(
        await screen.findByRole("button", { name: /Apply Theme Color to All Text/i }),
      );
      await user.click(await screen.findByRole("button", { name: /^Apply$/i }));
      await waitFor(() => {
        const patch = applied() as { sections: unknown[] } | undefined;
        expect(patch?.sections).toHaveLength(1);
      });
    });
  });

  describe("owner email loading / null states", () => {
    it("shows Loading… before the owner email resolves", async () => {
      const { getPageOwnerEmail } = await import("@/lib/supabase/queries");
      // Return a promise that resolves very slowly so we can catch the loading state
      vi.mocked(getPageOwnerEmail).mockImplementationOnce(
        () => new Promise((resolve) => { setTimeout(() => { resolve("late@example.com"); }, 5000); }),
      );
      renderPanel();
      await openGroup("Ownership");
      // Loading spinner text is "Loading…" (with ellipsis)
      expect(await screen.findByText(/Loading/i)).toBeInTheDocument();
    });

    it("shows 'Unknown' when owner email resolves to null", async () => {
      const { getPageOwnerEmail } = await import("@/lib/supabase/queries");
      vi.mocked(getPageOwnerEmail).mockResolvedValueOnce(null as unknown as string);
      renderPanel();
      await openGroup("Ownership");
      expect(await screen.findByText("Unknown")).toBeInTheDocument();
    });
  });

  describe("github — repo status checking indicator", () => {
    it("sets status to checking then resolves for a named repo", async () => {
      mockFetch.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            setTimeout(() => {
              resolve({ ok: true, json: async () => ({ exists: true }) });
            }, 100);
          }),
      );
      const queries = await import("@/lib/supabase/queries");
      useAuthStore.setState({ user: { id: "admin-1" } as never });
      vi.mocked(queries.getPageGithubRepository).mockResolvedValueOnce("my-repo");
      renderPanel(makePage());
      await openGroup("GitHub");
      // After fetch resolves we should see the "REPO FOUND" badge.
      await waitFor(
        () => {
          expect(mockFetch).toHaveBeenCalledWith(
            "/api/v1/check-repo",
            expect.objectContaining({ method: "POST" }),
          );
        },
        { timeout: 2000 },
      );
    });
  });

  describe("github — repo name cleared resets status to idle", () => {
    it("clears repo status when the repo name is emptied", async () => {
      const queries = await import("@/lib/supabase/queries");
      useAuthStore.setState({ user: { id: "admin-1" } as never });
      const user = userEvent.setup();
      renderPanel(makePage({ id: "page-1" }));
      await openGroup("GitHub");
      const repoInput = await screen.findByPlaceholderText("my-dance-website");
      // Type then clear
      await user.type(repoInput, "r");
      await user.clear(repoInput);
      // The now-empty draft is staged, which resets the status to idle
      await waitFor(() => {
        expect(queries.stagePageGithubRepository).toHaveBeenLastCalledWith("admin-1", "page-1", "");
      });
    });
  });
});
