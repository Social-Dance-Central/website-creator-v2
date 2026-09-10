import { describe, it, expect, vi, beforeEach } from "vitest";

// --- Mock the supabase client module ---------------------------------------
// The query layer calls getSupabaseClient(); we hand it a chainable stub whose
// terminal results we control per-test.
const order = vi.fn();
const eqSelect = vi.fn(() => ({ order }));
const select = vi.fn(() => ({ eq: eqSelect }));
const eqDelete = vi.fn();
const del = vi.fn(() => ({ eq: eqDelete }));
const eqUpdate = vi.fn();
const update = vi.fn(() => ({ eq: eqUpdate }));
const from = vi.fn(() => ({ select, delete: del, update }));
const rpc = vi.fn();

vi.mock("../client", () => ({
  getSupabaseClient: () => ({ from, rpc }),
}));

import {
  listCollaborators,
  addCollaborator,
  removeCollaborator,
  updateCollaboratorRole,
} from "../queries";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("listCollaborators", () => {
  it("maps rows to Collaborator objects ordered by invited_at", async () => {
    order.mockResolvedValueOnce({
      data: [
        {
          id: "c1",
          user_id: "u1",
          role: "editor",
          invited_email: "a@b.com",
          accepted_at: "2024-01-01T00:00:00Z",
          invited_at: "2024-01-01T00:00:00Z",
        },
      ],
      error: null,
    });

    const result = await listCollaborators("page-1");

    expect(from).toHaveBeenCalledWith("page_collaborators");
    expect(eqSelect).toHaveBeenCalledWith("page_id", "page-1");
    expect(order).toHaveBeenCalledWith("invited_at", { ascending: true });
    expect(result).toEqual([
      {
        id: "c1",
        user_id: "u1",
        role: "editor",
        invited_email: "a@b.com",
        accepted_at: "2024-01-01T00:00:00Z",
        invited_at: "2024-01-01T00:00:00Z",
      },
    ]);
  });

  it("returns [] on error", async () => {
    order.mockResolvedValueOnce({ data: null, error: { message: "boom" } });
    const result = await listCollaborators("page-1");
    expect(result).toEqual([]);
  });
});

describe("addCollaborator", () => {
  it("returns the parsed jsonb status on success", async () => {
    rpc.mockResolvedValueOnce({
      data: { status: "ok", user_id: "u2", role: "editor" },
      error: null,
    });

    const result = await addCollaborator("page-1", "New@Example.com", "editor");

    expect(rpc).toHaveBeenCalledWith("add_collaborator", {
      p_page_id: "page-1",
      p_email: "New@Example.com",
      p_role: "editor",
    });
    expect(result).toEqual({ status: "ok", user_id: "u2", role: "editor" });
  });

  it("passes through a user_not_found status", async () => {
    rpc.mockResolvedValueOnce({ data: { status: "user_not_found" }, error: null });
    const result = await addCollaborator("page-1", "x@y.com", "viewer");
    expect(result).toEqual({ status: "user_not_found" });
  });

  it("passes through an is_owner status", async () => {
    rpc.mockResolvedValueOnce({ data: { status: "is_owner" }, error: null });
    const result = await addCollaborator("page-1", "x@y.com", "editor");
    expect(result).toEqual({ status: "is_owner" });
  });

  it("throws a friendly Error when the RPC errors", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "not authorized" } });
    await expect(addCollaborator("page-1", "x@y.com", "editor")).rejects.toThrow(
      /Couldn't add collaborator: not authorized/,
    );
  });

  it("maps a 42501 permission error to a clear message", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "not authorized" } });
    await expect(addCollaborator("page-1", "x@y.com", "editor")).rejects.toThrow(
      /don't have permission to add collaborators/,
    );
  });

  it("maps a PostgREST missing-function error to a migration hint", async () => {
    rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "PGRST202", message: "Could not find the function public.add_collaborator" },
    });
    await expect(addCollaborator("page-1", "x@y.com", "editor")).rejects.toThrow(
      /migration hasn't been applied/,
    );
  });
});

describe("removeCollaborator", () => {
  it("returns true when the delete succeeds", async () => {
    eqDelete.mockResolvedValueOnce({ error: null });
    const ok = await removeCollaborator("c1");
    expect(from).toHaveBeenCalledWith("page_collaborators");
    expect(eqDelete).toHaveBeenCalledWith("id", "c1");
    expect(ok).toBe(true);
  });

  it("returns false when the delete fails", async () => {
    eqDelete.mockResolvedValueOnce({ error: { message: "denied" } });
    const ok = await removeCollaborator("c1");
    expect(ok).toBe(false);
  });
});

describe("updateCollaboratorRole", () => {
  it("updates the row's role and returns true on success", async () => {
    eqUpdate.mockResolvedValueOnce({ error: null });
    const ok = await updateCollaboratorRole("c1", "viewer");
    expect(from).toHaveBeenCalledWith("page_collaborators");
    expect(update).toHaveBeenCalledWith({ role: "viewer" });
    expect(eqUpdate).toHaveBeenCalledWith("id", "c1");
    expect(ok).toBe(true);
  });

  it("returns false when the update fails", async () => {
    eqUpdate.mockResolvedValueOnce({ error: { message: "denied" } });
    const ok = await updateCollaboratorRole("c1", "editor");
    expect(ok).toBe(false);
  });
});
