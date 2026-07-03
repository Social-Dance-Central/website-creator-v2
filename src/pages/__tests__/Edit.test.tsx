/**
 * Edit.tsx smoke test.
 *
 * Edit is a heavy orchestrator (supabase auth, page CRUD, EditorLayout). We
 * mock all external dependencies and only verify that:
 *   1. The loading screen renders while auth/page loading is in progress.
 *   2. The component does not crash on mount.
 *
 * Full editor-layout behavior is covered by EditorLayout's own tests.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";

// ---------------------------------------------------------------------------
// Mocks — hoisted so they are in place before any module is imported
// ---------------------------------------------------------------------------
const { mockGetSession, mockOnAuthStateChange } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockOnAuthStateChange: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: vi.fn(() => ({
    auth: {
      getSession: mockGetSession,
      onAuthStateChange: mockOnAuthStateChange,
    },
  })),
}));

vi.mock("@/lib/supabase/queries", () => ({
  checkIsAdmin: vi.fn().mockResolvedValue(false),
  createPage: vi.fn(),
  listMyPages: vi.fn().mockResolvedValue([]),
  fetchPage: vi.fn(),
  savePage: vi.fn(),
}));

vi.mock("@/hooks/editor/use-page-crud", () => ({
  usePageCrud: vi.fn(() => ({
    isLoading: true,
    error: null,
    loadPage: vi.fn(),
    loadPageById: vi.fn(),
    savePage: vi.fn(),
  })),
}));

// EditorLayout is large; replace with a stub to keep the test fast
vi.mock("@/components/editor/EditorLayout", () => ({
  EditorLayout: () => <div data-testid="editor-layout" />,
}));

import Edit from "@/pages/Edit";

function wrapEdit(path = "/edit") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/edit" element={<Edit />} />
        <Route path="/edit/:pageId" element={<Edit />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Edit page — loading state", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Auth check is pending — component stays in loading state
    mockGetSession.mockReturnValue(new Promise(() => { /* pending */ }));
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
  });

  it("renders without crashing on mount", () => {
    const { container } = wrapEdit();
    expect(container.firstChild).not.toBeNull();
  });

  it("shows a loading indicator while auth is in progress", () => {
    const { getByText } = wrapEdit();
    expect(getByText(/loading editor/i)).toBeTruthy();
  });

  it("renders without crashing when a pageId param is provided", () => {
    const { container } = wrapEdit("/edit/page-abc");
    expect(container.firstChild).not.toBeNull();
  });
});
