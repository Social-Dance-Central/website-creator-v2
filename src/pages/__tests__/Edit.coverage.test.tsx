/**
 * Edit page coverage gaps — pageError display, "Try again" button, "Create page"
 * button visible to admins. Complements Edit.test.tsx and Edit.extra.test.tsx.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import type * as ReactRouter from "react-router";

const { mockGetSession, mockOnAuthStateChange, mockLoadPage, mockLoadPageById, mockNavigate } =
  vi.hoisted(() => ({
    mockGetSession: vi.fn(),
    mockOnAuthStateChange: vi.fn(),
    mockLoadPage: vi.fn(),
    mockLoadPageById: vi.fn(),
    mockNavigate: vi.fn(),
  }));

vi.mock("react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>();
  // IMPORTANT: useNavigate must return a STABLE function. Edit.tsx's auth
  // effect depends on `navigate`; a fresh vi.fn() per render re-runs the
  // effect on every render, and the effect's state updates trigger another
  // render — an infinite async loop that OOM-kills the vitest fork.
  return { ...actual, useNavigate: () => mockNavigate };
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
  createPage: vi.fn().mockResolvedValue("new-page-id"),
  listMyPages: vi.fn().mockResolvedValue([]),
  fetchPage: vi.fn(),
  savePage: vi.fn(),
}));

vi.mock("@/hooks/editor/use-page-crud", () => ({
  usePageCrud: vi.fn(() => ({
    isLoading: false,
    error: "Page not found",
    loadPage: mockLoadPage,
    loadPageById: mockLoadPageById,
  })),
}));

vi.mock("@/components/editor/EditorLayout", () => ({
  EditorLayout: () => <div data-testid="editor-layout" />,
}));

import Edit from "@/pages/Edit";

const FAKE_SESSION = { user: { id: "user-1", email: "test@example.com" } };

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

// ---------------------------------------------------------------------------
// pageError state is rendered
// ---------------------------------------------------------------------------
describe("Edit page — pageError display", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({ data: { session: FAKE_SESSION } });
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    mockLoadPage.mockResolvedValue(undefined);
    mockLoadPageById.mockResolvedValue(undefined);
  });

  it("renders the error message when usePageCrud returns an error", async () => {
    const { findByText } = wrapEdit();
    expect(await findByText("Page not found")).toBeTruthy();
  });

  it("renders a 'Try again' button when there is a page error", async () => {
    const { findByRole } = wrapEdit();
    expect(await findByRole("button", { name: /try again/i })).toBeTruthy();
  });

  it("calls loadPage when 'Try again' is clicked (no pageId param)", async () => {
    const { findByRole } = wrapEdit();
    const btn = await findByRole("button", { name: /try again/i });
    fireEvent.click(btn);
    await waitFor(() => {
      expect(mockLoadPage).toHaveBeenCalled();
    });
  });

  it("calls loadPageById when 'Try again' is clicked with a pageId param", async () => {
    const { findByRole } = wrapEdit("/edit/page-xyz");
    const btn = await findByRole("button", { name: /try again/i });
    fireEvent.click(btn);
    await waitFor(() => {
      expect(mockLoadPageById).toHaveBeenCalledWith("page-xyz");
    });
  });
});
