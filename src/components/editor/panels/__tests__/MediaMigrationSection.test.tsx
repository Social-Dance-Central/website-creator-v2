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

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => ({
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: { session: { access_token: "tok-123" } },
      }),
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
  return {
    getState: () => ({
      page,
      setPage: vi.fn(),
      updatePage: vi.fn(),
      markSaving: vi.fn(),
      markSaved: vi.fn(),
      markError: vi.fn(),
    }),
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
  });

  describe("initial render", () => {
    it("shows Media Migration heading", () => {
      renderSection();
      expect(screen.getByText("Media Migration")).toBeInTheDocument();
    });

    it("shows 'No Supabase-hosted media found' when page has no supabase URLs", () => {
      renderSection(makePage());
      expect(
        screen.getByText("No Supabase-hosted media found"),
      ).toBeInTheDocument();
    });

    it("shows the count when page contains Supabase storage URLs", () => {
      const page = makePage({
        hero_image:
          "https://abc.supabase.co/storage/v1/object/public/bucket/img.jpg",
      } as Partial<Page>);
      renderSection(page);
      expect(screen.getByText("1 media file(s) on Supabase")).toBeInTheDocument();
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
    it("calls /api/v1/health and toasts error when R2 public URL is missing", async () => {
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

    it("toasts error when /health endpoint fails", async () => {
      const { toast } = await import("sonner");
      mockFetch.mockResolvedValueOnce({ ok: false, status: 500 });
      const user = userEvent.setup();
      renderSection();
      await user.click(screen.getByRole("button", { name: /Fix media links/i }));
      await waitFor(() => {
        expect(toast.error).toHaveBeenCalled();
      });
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
  });
});
