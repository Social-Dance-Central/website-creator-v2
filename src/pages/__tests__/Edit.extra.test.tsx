/**
 * Additional Edit page tests — covers uncovered branches:
 * authenticated session → EditorLayout rendered, sign-in redirect on no session,
 * sign-in redirect on auth exception, pageId param variant.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import type * as ReactRouter from "react-router";

const { mockGetSession, mockOnAuthStateChange, mockNavigate } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockOnAuthStateChange: vi.fn(),
  mockNavigate: vi.fn(),
}));

vi.mock("react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>();
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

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
    isLoading: false,
    error: null,
    loadPage: vi.fn().mockResolvedValue(undefined),
    loadPageById: vi.fn().mockResolvedValue(undefined),
    savePage: vi.fn(),
  })),
}));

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
        <Route path="/sign-in" element={<div data-testid="sign-in-page" />} />
      </Routes>
    </MemoryRouter>,
  );
}

const FAKE_USER = { id: "user-123", email: "test@example.com" };
const FAKE_SESSION = { user: FAKE_USER };

// ---------------------------------------------------------------------------
// Tests — authenticated: EditorLayout is rendered
// ---------------------------------------------------------------------------
describe("Edit page — authenticated session", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({ data: { session: FAKE_SESSION } });
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
  });

  it("renders the EditorLayout once auth resolves", async () => {
    const { findByTestId } = wrapEdit();
    expect(await findByTestId("editor-layout")).toBeTruthy();
  });

  it("renders EditorLayout when a pageId param is provided", async () => {
    const { findByTestId } = wrapEdit("/edit/page-xyz");
    expect(await findByTestId("editor-layout")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Tests — unauthenticated: redirect to /sign-in
// ---------------------------------------------------------------------------
describe("Edit page — unauthenticated session", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({ data: { session: null } });
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
  });

  it("calls navigate('/sign-in') when no session is found", async () => {
    wrapEdit();
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/sign-in");
    });
  });
});

// ---------------------------------------------------------------------------
// Tests — auth error: redirect to /sign-in
// ---------------------------------------------------------------------------
describe("Edit page — auth error", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockRejectedValue(new Error("Network error"));
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
  });

  it("calls navigate('/sign-in') when getSession throws", async () => {
    wrapEdit();
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/sign-in");
    });
  });
});

// ---------------------------------------------------------------------------
// Tests — onAuthStateChange session=null triggers redirect
// ---------------------------------------------------------------------------
describe("Edit page — onAuthStateChange sign-out", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Initial getSession is still pending so the component doesn't mount fully
    mockGetSession.mockReturnValue(new Promise(() => {}));
    // But onAuthStateChange fires with null session immediately
    mockOnAuthStateChange.mockImplementation((cb: (event: string, session: null) => void) => {
      cb("SIGNED_OUT", null);
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });
  });

  it("calls navigate('/sign-in') when the auth state change fires with no session", async () => {
    wrapEdit();
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/sign-in");
    });
  });
});
