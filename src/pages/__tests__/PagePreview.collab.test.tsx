/**
 * @file PagePreview.collab.test.tsx
 * @description FLAG-ON collab branch of the standalone preview. With
 * `VITE_YJS_EDITOR` mocked on and an authenticated editor, PagePreview must go
 * LIVE — render from the shared Y.Doc (including unsaved edits) and re-render on
 * doc changes — while a non-editor / anonymous viewer keeps the last-saved
 * pages_v2 fallback. The provider is mocked so no websocket server is required;
 * the flag-off fallback path is covered by PagePreview.test.tsx.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Page } from "@/types";

// Mock the Hocuspocus provider: record its config, expose the bound doc, and
// (once a test opts in) hydrate that doc + fire onSynced, standing in for the
// server's onLoadDocument. No socket is opened.
const { providerState } = vi.hoisted(() => ({
  providerState: {
    instances: [] as { config: Record<string, unknown> }[],
    hydrate: null as null | ((doc: unknown) => void),
    destroyed: 0,
  },
}));

vi.mock("@hocuspocus/provider", () => {
  class HocuspocusProvider {
    synced = false;
    setAwarenessField = vi.fn();
    destroy = vi.fn(() => { providerState.destroyed += 1; });
    constructor(config: Record<string, unknown>) {
      providerState.instances.push({ config });
      queueMicrotask(() => {
        providerState.hydrate?.(config.document);
        this.synced = true;
        (config.onSynced as (d: { state: boolean }) => void)?.({ state: true });
      });
    }
  }
  return { HocuspocusProvider };
});

const { mockFrom, mockFetchPage } = vi.hoisted(() => ({
  mockFrom: vi.fn(),
  mockFetchPage: vi.fn(),
}));

const mockGetSession = vi.fn();
vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: vi.fn(() => ({ from: mockFrom, auth: { getSession: mockGetSession } })),
}));

vi.mock("@/lib/supabase/queries", () => ({ fetchPage: mockFetchPage }));

vi.mock("@/components/public/PublicLanding", () => ({
  PublicLanding: ({ page }: { page: Page | null }) => (
    <div data-testid="public-landing">{page?.title ?? "no-title"}</div>
  ),
}));

import PagePreview from "@/pages/PagePreview";
import { applyPageToYDoc, COLLAB_YDOC_SCHEMA_VERSION } from "@/lib/editor/yjs/page-ydoc";
import type * as Y from "yjs";

const PAGE_ID = "11111111-1111-1111-1111-111111111111";

const savedPage = (title: string): Page => ({
  id: PAGE_ID,
  owner_id: "owner-1",
  title,
  sections: [],
} as unknown as Page);

const livePage = (title: string): Page => ({
  id: PAGE_ID,
  title,
  sections: [],
} as unknown as Page);

function mountPreview() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/p/my-test-event"]}>
        <Routes>
          <Route path="/p/:slug" element={<PagePreview />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function mockAuth(accessToken: string | null) {
  mockGetSession.mockResolvedValue({
    data: { session: accessToken ? { access_token: accessToken } : null },
  });
}

/** pages_v2 slug-resolution select + last-saved fetch fallback. */
function mockSavedPage(title: string) {
  mockFrom.mockReturnValue({
    select: vi.fn().mockResolvedValue({
      data: [{ id: PAGE_ID, title: "My Test Event" }],
      error: null,
    }),
  });
  mockFetchPage.mockResolvedValue(savedPage(title));
}

function stubSessionFetch(ok: boolean) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
    ok,
    status: ok ? 200 : 403,
    json: async () => ({ authorityEpoch: 1, schemaVersion: COLLAB_YDOC_SCHEMA_VERSION }),
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  // Collab flag ON for this suite. PagePreview reads the INLINE
  // `import.meta.env.VITE_YJS_EDITOR` (so the chunk is tree-shaken from a default
  // build), so enable it via stubEnv rather than mocking the flag module.
  vi.stubEnv("VITE_YJS_EDITOR", "true");
  providerState.instances.length = 0;
  providerState.hydrate = null;
  providerState.destroyed = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("PagePreview — collab live (flag ON)", () => {
  it("renders from the live Y.Doc for an editor and updates on doc change", async () => {
    mockSavedPage("Saved Title");
    mockAuth("token-abc");
    stubSessionFetch(true);
    providerState.hydrate = (doc) => { applyPageToYDoc(doc as Y.Doc, livePage("Live Title")); };

    const { findByTestId } = mountPreview();

    // Live doc content wins over the last-saved pages_v2 render.
    await waitFor(() => {
      expect(findByTestId("public-landing")).toBeTruthy();
    });
    const landing = await findByTestId("public-landing");
    await waitFor(() => { expect(landing.textContent).toBe("Live Title"); });

    // No presence identity is written — the preview never looks like an editor.
    const provider = providerState.instances[0]!;
    expect(provider.config.user).toBeUndefined();

    // A subsequent doc change (a collaborator's unsaved edit) re-renders live.
    const doc = provider.config.document as Y.Doc;
    await act(async () => { applyPageToYDoc(doc, livePage("Edited Live")); });
    await waitFor(() => { expect(landing.textContent).toBe("Edited Live"); });
  });

  it("falls back to the last-saved page when the viewer cannot edit (session 403)", async () => {
    mockSavedPage("Saved Title");
    mockAuth("token-abc");
    stubSessionFetch(false); // fetchCollabSession throws → fallback

    const { findByTestId } = mountPreview();
    const landing = await findByTestId("public-landing");
    await waitFor(() => { expect(landing.textContent).toBe("Saved Title"); });
    // A rejected session must never construct a provider.
    expect(providerState.instances).toHaveLength(0);
  });

  it("falls back for an anonymous viewer (no access token) without touching collab", async () => {
    mockSavedPage("Saved Title");
    mockAuth(null);
    stubSessionFetch(true);

    const { findByTestId } = mountPreview();
    const landing = await findByTestId("public-landing");
    await waitFor(() => { expect(landing.textContent).toBe("Saved Title"); });
    expect(providerState.instances).toHaveLength(0);
    expect((globalThis.fetch as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
  });

  it("tears down the provider on unmount", async () => {
    mockSavedPage("Saved Title");
    mockAuth("token-abc");
    stubSessionFetch(true);
    providerState.hydrate = (doc) => { applyPageToYDoc(doc as Y.Doc, livePage("Live Title")); };

    const { findByTestId, unmount } = mountPreview();
    const landing = await findByTestId("public-landing");
    await waitFor(() => { expect(landing.textContent).toBe("Live Title"); });
    expect(providerState.instances).toHaveLength(1);

    unmount();
    await waitFor(() => { expect(providerState.destroyed).toBe(1); });
  });
});
