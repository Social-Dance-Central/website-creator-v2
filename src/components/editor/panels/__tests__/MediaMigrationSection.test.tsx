/**
 * MediaMigrationSection tests.
 *
 * Mocks: supabase client, use-page-crud, fetch, sonner/toast.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MediaMigrationSection } from "../MediaMigrationSection";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

// ── Mocks ──────────────────────────────────────────────────────────────────

const { mockGetSession } = vi.hoisted(() => ({ mockGetSession: vi.fn() }));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => ({
    auth: {
      getSession: mockGetSession,
    },
  }),
}));

const mockSavePage = vi.fn().mockResolvedValue(true);
vi.mock("@/hooks/editor/use-page-crud", () => ({
  usePageCrud: () => ({ savePage: mockSavePage }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

// ── Helpers ────────────────────────────────────────────────────────────────

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Test Page",
    sections: [],
    ...overrides,
  } as unknown as Page;
}

function makeStore(page: Page): EditorStoreApi {
  const state = {
    page,
    setPage: vi.fn((next: Page) => { state.page = next; }),
    // The migration/repair flows write through replacePage (an edit, which keeps
    // the document dirty), never setPage (a load, which resets it to clean).
    replacePage: vi.fn((next: Page) => { state.page = next; }),
    updatePage: vi.fn(),
    markSaving: vi.fn(),
    markSaved: vi.fn(),
    markError: vi.fn(),
  };
  return {
    getState: () => state,
  } as unknown as EditorStoreApi;
}

function renderSection(page: Page = makePage()) {
  const store = makeStore(page);
  render(<MediaMigrationSection page={page} storeApi={store} />);
  return { store };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("MediaMigrationSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok-123" } },
    });
  });

  describe("initial render", () => {
    it("shows Media Migration heading", () => {
      renderSection();
      expect(screen.getByText("Media Migration")).toBeInTheDocument();
    });

    it("shows 'No external media found' when page has no external media URLs", () => {
      renderSection(makePage());
      expect(
        screen.getByText("No external media found"),
      ).toBeInTheDocument();
    });

    it("shows the count when page contains external media URLs", () => {
      const page = makePage({
        hero_image:
          "https://abc.supabase.co/storage/v1/object/public/bucket/img.jpg",
      } as Partial<Page>);
      renderSection(page);
      expect(screen.getByText("1 external media file(s) found")).toBeInTheDocument();
    });

    it("renders the Migrate to R2 button", () => {
      renderSection();
      expect(
        screen.getByRole("button", { name: /Migrate to R2/i }),
      ).toBeInTheDocument();
    });

    it("disables Migrate to R2 when there are no URLs", () => {
      renderSection();
      expect(
        screen.getByRole("button", { name: /Migrate to R2/i }),
      ).toBeDisabled();
    });

    it("renders the Fix media links button", () => {
      renderSection();
      expect(
        screen.getByRole("button", { name: /Fix media links/i }),
      ).toBeInTheDocument();
    });

    it("renders the Scan button", () => {
      renderSection();
      expect(
        screen.getByRole("button", { name: /Scan/i }),
      ).toBeInTheDocument();
    });
  });

  describe("fix media links (repair flow)", () => {
    it("authenticates the diagnostics request and saves repaired media links", async () => {
      const page = makePage({
        hero_image: "https://stale.example.com/pages/page-1/media/img.jpg",
      });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ r2Media: { publicUrl: "https://media.example.com/" } }),
      });
      const user = userEvent.setup();
      const { store } = renderSection(page);

      await user.click(screen.getByRole("button", { name: /Fix media links/i }));

      await waitFor(() => {
        expect(mockSavePage).toHaveBeenCalledOnce();
      });
      expect(mockFetch).toHaveBeenCalledExactlyOnceWith("/api/v1/health/diagnostics", {
        headers: { Authorization: "Bearer tok-123" },
        // A deadline: a stalled server must not leave the button spinning forever.
        signal: expect.any(AbortSignal),
      });
      expect(store.getState().replacePage).toHaveBeenCalledWith({
        ...page,
        hero_image: "https://media.example.com/pages/page-1/media/img.jpg",
      });
    });

    it("requires a session before requesting diagnostics or changing the page", async () => {
      const { toast } = await import("sonner");
      mockGetSession.mockResolvedValueOnce({ data: { session: null } });
      const user = userEvent.setup();
      const { store } = renderSection();

      await user.click(screen.getByRole("button", { name: /Fix media links/i }));

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith("You must be signed in to repair media links");
      });
      expect(mockFetch).not.toHaveBeenCalled();
      expect(store.getState().replacePage).not.toHaveBeenCalled();
      expect(mockSavePage).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: /Fix media links/i })).toBeEnabled();
    });

    it("toasts error when diagnostics reports a missing R2 public URL", async () => {
      const { toast } = await import("sonner");
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ r2Media: { publicUrl: "" } }),
      });
      const user = userEvent.setup();
      renderSection();
      await user.click(screen.getByRole("button", { name: /Fix media links/i }));
      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith(
          expect.stringMatching(/R2 public URL|R2_MEDIA_BUCKET_PUBLIC_URL/i),
        );
      });
    });

    it.each([401, 403, 500])("leaves the page unchanged when diagnostics returns %s", async (status) => {
      const { toast } = await import("sonner");
      mockFetch.mockResolvedValueOnce({ ok: false, status });
      const user = userEvent.setup();
      const { store } = renderSection();
      await user.click(screen.getByRole("button", { name: /Fix media links/i }));
      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith(`HTTP ${String(status)}`);
      });
      expect(store.getState().replacePage).not.toHaveBeenCalled();
      expect(mockSavePage).not.toHaveBeenCalled();
    });
  });

  describe("fetch deadlines (TEST-REGR-7)", () => {
    const timeoutError = () => new DOMException("The operation was aborted due to timeout", "TimeoutError");
    const externalPage = () =>
      makePage({
        hero_image: "https://abc.supabase.co/storage/v1/object/public/bucket/img.jpg",
      } as Partial<Page>);

    it("gives the migrate request a deadline and tells the user when it passes", async () => {
      const { toast } = await import("sonner");
      mockFetch.mockRejectedValueOnce(timeoutError());
      const user = userEvent.setup();
      renderSection(externalPage());
      await user.click(screen.getByRole("button", { name: /Migrate to R2/i }));
      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/timed out after 5 minutes/i));
      });
      const init = mockFetch.mock.calls[0]?.[1] as RequestInit;
      expect(init.signal).toBeInstanceOf(AbortSignal);
      expect(screen.getByRole("button", { name: /Migrate to R2/i })).toBeEnabled();
    });

    it("gives the diagnostics request a deadline and reports a timeout clearly", async () => {
      const { toast } = await import("sonner");
      mockFetch.mockRejectedValueOnce(timeoutError());
      const user = userEvent.setup();
      renderSection();
      await user.click(screen.getByRole("button", { name: /Fix media links/i }));
      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith("The server did not answer in time. Try again.");
      });
      expect(screen.getByRole("button", { name: /Fix media links/i })).toBeEnabled();
    });
  });

  describe("migrate flow error handling", () => {
    it("toasts error when migrate-media-to-r2 returns !ok", async () => {
      const { toast } = await import("sonner");
      // page with supabase URL so migrate button is enabled
      const page = makePage({
        hero_image:
          "https://abc.supabase.co/storage/v1/object/public/bucket/img.jpg",
      } as Partial<Page>);
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: () => Promise.resolve({ error: "Bad request" }),
      });
      const user = userEvent.setup();
      renderSection(page);
      await user.click(screen.getByRole("button", { name: /Migrate to R2/i }));
      await waitFor(() => {
        expect(toast.error).toHaveBeenCalled();
      });
    });

    it("toasts R2 not configured error when configured=false", async () => {
      const { toast } = await import("sonner");
      const page = makePage({
        hero_image:
          "https://abc.supabase.co/storage/v1/object/public/bucket/img.jpg",
      } as Partial<Page>);
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ configured: false }),
      });
      const user = userEvent.setup();
      renderSection(page);
      await user.click(screen.getByRole("button", { name: /Migrate to R2/i }));
      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith(
          expect.stringMatching(/R2 is not configured/i),
        );
      });
    });

    it("toasts success after a successful migration with urlMapping", async () => {
      const { toast } = await import("sonner");
      const page = makePage({
        hero_image:
          "https://abc.supabase.co/storage/v1/object/public/bucket/img.jpg",
      } as Partial<Page>);
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            configured: true,
            migrated: 1,
            urlMapping: {
              "https://abc.supabase.co/storage/v1/object/public/bucket/img.jpg":
                "https://r2.example.com/pages/page-1/media/img.jpg",
            },
          }),
      });
      const user = userEvent.setup();
      renderSection(page);
      await user.click(screen.getByRole("button", { name: /Migrate to R2/i }));
      await waitFor(() => {
        expect(toast.success).toHaveBeenCalledWith(
          expect.stringMatching(/Migrated 1 file/i),
        );
      });
    });

    it("toasts warning when migration has partial errors", async () => {
      const { toast } = await import("sonner");
      const page = makePage({
        hero_image:
          "https://abc.supabase.co/storage/v1/object/public/bucket/img.jpg",
      } as Partial<Page>);
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            configured: true,
            migrated: 0,
            urlMapping: {},
            errors: ["NoSuchBucket"],
          }),
      });
      const user = userEvent.setup();
      renderSection(page);
      await user.click(screen.getByRole("button", { name: /Migrate to R2/i }));
      await waitFor(() => {
        expect(toast.warning).toHaveBeenCalled();
      });
    });

    it("toasts info when migrate returns configured=true but migrated=0 and no errors", async () => {
      const { toast } = await import("sonner");
      const page = makePage({
        hero_image:
          "https://abc.supabase.co/storage/v1/object/public/bucket/img.jpg",
      } as Partial<Page>);
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({ configured: true, migrated: 0, urlMapping: {} }),
      });
      const user = userEvent.setup();
      renderSection(page);
      await user.click(screen.getByRole("button", { name: /Migrate to R2/i }));
      await waitFor(() => {
        expect(toast.info).toHaveBeenCalledWith("No media was migrated");
      });
    });
  });

  describe("scan button", () => {
    it("re-scans and updates URL count when Scan is clicked", async () => {
      const user = userEvent.setup();
      renderSection(makePage());
      // Initial: no external media
      expect(screen.getByText("No external media found")).toBeInTheDocument();
      // Clicking Scan re-runs scanExternalMediaUrls with the current store page
      await user.click(screen.getByRole("button", { name: /Scan/i }));
      // Still no external media — just verifying it doesn't throw
      expect(screen.getByText("No external media found")).toBeInTheDocument();
    });
  });

  describe("repair flow success", () => {
    it("toasts success when repair finds links to fix", async () => {
      const { toast } = await import("sonner");
      // Build a page that has an R2 media key with the wrong prefix
      const page = makePage({
        hero_image: "https://old-base.example.com/pages/page-1/media/hero.jpg",
      } as Partial<Page>);
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({ r2Media: { publicUrl: "https://r2.example.com" } }),
      });
      const user = userEvent.setup();
      renderSection(page);
      await user.click(screen.getByRole("button", { name: /Fix media links/i }));
      await waitFor(() => {
        expect(toast.success).toHaveBeenCalledWith(
          expect.stringMatching(/Re-pointed/i),
        );
      });
    });

    it("toasts info when repair finds no links to fix", async () => {
      const { toast } = await import("sonner");
      // Page with no R2 media references
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({ r2Media: { publicUrl: "https://r2.example.com" } }),
      });
      const user = userEvent.setup();
      renderSection(makePage());
      await user.click(screen.getByRole("button", { name: /Fix media links/i }));
      await waitFor(() => {
        expect(toast.info).toHaveBeenCalledWith("No media links needed fixing");
      });
    });
  });

  describe("external URL detection — non-Supabase hosts", () => {
    it("detects external CDN image URLs as external media", () => {
      const page = makePage({
        hero_image: "https://images.unsplash.com/photo-abc.jpg",
      } as Partial<Page>);
      renderSection(page);
      expect(screen.getByText("1 external media file(s) found")).toBeInTheDocument();
    });
  });
});
