/**
 * useCollaborators: load/reload, add-by-email outcomes (ok / unknown user / already owner / generic /
 * thrown), and the optimistic role change + removal with rollback. The query layer is the seam
 * (network); the hook's state transitions and the toasts it raises are what is asserted.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

const { toast, queries } = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  queries: {
    listCollaborators: vi.fn(),
    addCollaborator: vi.fn(),
    removeCollaborator: vi.fn(),
    updateCollaboratorRole: vi.fn(),
  },
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/supabase/queries", () => queries);

import { useCollaborators } from "../use-collaborators";

const ROWS = [
  { id: "c1", user_id: "u1", role: "editor", invited_email: "a@x.test", accepted_at: null, invited_at: "2026-01-01" },
  { id: "c2", user_id: "u2", role: "viewer", invited_email: "b@x.test", accepted_at: null, invited_at: "2026-01-02" },
];

async function mount(pageId = "page-1") {
  const hook = renderHook(() => useCollaborators(pageId));
  await waitFor(() => { expect(hook.result.current.loading).toBe(false); });
  return hook;
}

beforeEach(() => {
  vi.clearAllMocks();
  queries.listCollaborators.mockResolvedValue(ROWS);
});

describe("loading", () => {
  it("loads the collaborator list for the page", async () => {
    const { result } = await mount();
    expect(queries.listCollaborators).toHaveBeenCalledWith("page-1");
    expect(result.current.collaborators).toEqual(ROWS);
    expect(result.current.loadError).toBeNull();
  });

  it("does not query while the page id is transiently empty", () => {
    const { result } = renderHook(() => useCollaborators(""));
    expect(queries.listCollaborators).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(true);
  });

  it("surfaces a load failure as an error state and a toast", async () => {
    queries.listCollaborators.mockRejectedValue(new Error("boom"));
    const { result } = await mount();
    expect(result.current.loadError).toMatch(/Could not load collaborators/);
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/Could not load collaborators/));
    expect(result.current.collaborators).toEqual([]);
  });

  it("reload re-pulls the list, and reports its own failure", async () => {
    const { result } = await mount();
    queries.listCollaborators.mockResolvedValueOnce([ROWS[0]]);
    act(() => { result.current.reload(); });
    await waitFor(() => { expect(result.current.collaborators).toHaveLength(1); });

    queries.listCollaborators.mockRejectedValueOnce(new Error("again"));
    act(() => { result.current.reload(); });
    await waitFor(() => { expect(result.current.loadError).toMatch(/Could not load/); });
  });
});

describe("handleAdd", () => {
  it("ignores a blank email", async () => {
    const { result } = await mount();
    act(() => { result.current.setNewEmail("   "); });
    act(() => { result.current.handleAdd(); });
    expect(queries.addCollaborator).not.toHaveBeenCalled();
  });

  it("adds an editor, announces it, clears the field and reloads", async () => {
    queries.addCollaborator.mockResolvedValue({ status: "ok" });
    const { result } = await mount();
    act(() => { result.current.setNewEmail("  new@x.test "); });
    act(() => { result.current.handleAdd(); });
    await waitFor(() => { expect(result.current.adding).toBe(false); });
    expect(queries.addCollaborator).toHaveBeenCalledWith("page-1", "new@x.test", "editor");
    expect(toast.success).toHaveBeenCalledWith("new@x.test can now edit this page.");
    expect(result.current.newEmail).toBe("");
    expect(queries.listCollaborators).toHaveBeenCalledTimes(2);
  });

  it("uses the viewer wording when the viewer role is selected", async () => {
    queries.addCollaborator.mockResolvedValue({ status: "ok" });
    const { result } = await mount();
    act(() => { result.current.setNewRole("viewer"); });
    act(() => { result.current.setNewEmail("v@x.test"); });
    act(() => { result.current.handleAdd(); });
    await waitFor(() => { expect(toast.success).toHaveBeenCalled(); });
    expect(queries.addCollaborator).toHaveBeenCalledWith("page-1", "v@x.test", "viewer");
    expect(toast.success).toHaveBeenCalledWith("v@x.test can now view this page.");
  });

  it.each([
    ["user_not_found", "error", "No registered user with that email."],
    ["is_owner", "info", "That user already owns this page."],
    ["something_else", "error", "Couldn't add collaborator. Please try again."],
  ])("maps the %s outcome to a %s toast and keeps the typed email", async (status, kind, message) => {
    queries.addCollaborator.mockResolvedValue({ status });
    const { result } = await mount();
    act(() => { result.current.setNewEmail("x@x.test"); });
    act(() => { result.current.handleAdd(); });
    await waitFor(() => { expect(result.current.adding).toBe(false); });
    expect(toast[kind as "error" | "info"]).toHaveBeenCalledWith(message);
    expect(result.current.newEmail).toBe("x@x.test");
    expect(queries.listCollaborators).toHaveBeenCalledTimes(1);
  });

  it("shows the thrown error message, or a fallback for a non-Error", async () => {
    queries.addCollaborator.mockRejectedValueOnce(new Error("You don't have permission"));
    const { result } = await mount();
    act(() => { result.current.setNewEmail("x@x.test"); });
    act(() => { result.current.handleAdd(); });
    await waitFor(() => { expect(toast.error).toHaveBeenCalledWith("You don't have permission"); });

    queries.addCollaborator.mockRejectedValueOnce("nope");
    await waitFor(() => { expect(result.current.adding).toBe(false); });
    act(() => { result.current.handleAdd(); });
    await waitFor(() => { expect(toast.error).toHaveBeenCalledWith("Couldn't add collaborator."); });
  });

  it("does not start a second add while one is in flight", async () => {
    let resolve: (v: { status: string }) => void = () => undefined;
    queries.addCollaborator.mockReturnValue(new Promise((r) => { resolve = r; }));
    const { result } = await mount();
    act(() => { result.current.setNewEmail("x@x.test"); });
    act(() => { result.current.handleAdd(); });
    expect(result.current.adding).toBe(true);
    act(() => { result.current.handleAdd(); });
    expect(queries.addCollaborator).toHaveBeenCalledTimes(1);
    await act(async () => { resolve({ status: "is_owner" }); await Promise.resolve(); });
    await waitFor(() => { expect(result.current.adding).toBe(false); });
  });
});

describe("handleChangeRole", () => {
  it("applies the new role optimistically and keeps it on success", async () => {
    queries.updateCollaboratorRole.mockResolvedValue(true);
    const { result } = await mount();
    act(() => { result.current.handleChangeRole("c2", "editor"); });
    expect(result.current.collaborators.find((c) => c.id === "c2")?.role).toBe("editor");
    await waitFor(() => { expect(queries.updateCollaboratorRole).toHaveBeenCalledWith("c2", "editor"); });
    expect(toast.error).not.toHaveBeenCalled();
    expect(result.current.collaborators.find((c) => c.id === "c2")?.role).toBe("editor");
  });

  it("rolls back and warns when the update is refused", async () => {
    queries.updateCollaboratorRole.mockResolvedValue(false);
    const { result } = await mount();
    act(() => { result.current.handleChangeRole("c2", "editor"); });
    await waitFor(() => { expect(toast.error).toHaveBeenCalledWith("Couldn't change role. Please try again."); });
    expect(result.current.collaborators.find((c) => c.id === "c2")?.role).toBe("viewer");
  });

  it("rolls back and warns when the update throws", async () => {
    queries.updateCollaboratorRole.mockRejectedValue(new Error("net"));
    const { result } = await mount();
    act(() => { result.current.handleChangeRole("c1", "viewer"); });
    await waitFor(() => { expect(toast.error).toHaveBeenCalled(); });
    expect(result.current.collaborators.find((c) => c.id === "c1")?.role).toBe("editor");
  });
});

describe("handleRemove", () => {
  it("removes optimistically and confirms", async () => {
    queries.removeCollaborator.mockResolvedValue(true);
    const { result } = await mount();
    act(() => { result.current.handleRemove("c1"); });
    expect(result.current.collaborators.map((c) => c.id)).toEqual(["c2"]);
    await waitFor(() => { expect(toast.success).toHaveBeenCalledWith("Collaborator removed."); });
  });

  it.each([
    ["refused", () => { queries.removeCollaborator.mockResolvedValue(false); }],
    ["throws", () => { queries.removeCollaborator.mockRejectedValue(new Error("net")); }],
  ])("restores the row and warns when the removal %s", async (_label, arrange) => {
    arrange();
    const { result } = await mount();
    act(() => { result.current.handleRemove("c1"); });
    await waitFor(() => { expect(toast.error).toHaveBeenCalledWith("Couldn't remove collaborator. Please try again."); });
    expect(result.current.collaborators.map((c) => c.id)).toEqual(["c1", "c2"]);
  });
});
