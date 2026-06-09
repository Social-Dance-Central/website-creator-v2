import { describe, it, expect, vi, beforeEach } from "vitest";

// --- Mock the supabase client module ---------------------------------------
// The query layer calls getSupabaseClient(); we hand it a stub whose rpc()
// terminal result we control per-test.
const rpc = vi.fn();

vi.mock("../client", () => ({
  getSupabaseClient: () => ({ rpc }),
}));

import { getPageOwnerEmail, transferPageOwnership } from "../queries";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getPageOwnerEmail", () => {
  it("returns the email from the RPC", async () => {
    rpc.mockResolvedValueOnce({ data: "owner@example.com", error: null });

    const result = await getPageOwnerEmail("page-1");

    expect(rpc).toHaveBeenCalledWith("get_page_owner_email", { p_page_id: "page-1" });
    expect(result).toBe("owner@example.com");
  });

  it("returns null when the RPC returns no data", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null });
    expect(await getPageOwnerEmail("page-1")).toBeNull();
  });

  it("returns null on error", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "not authorized" } });
    expect(await getPageOwnerEmail("page-1")).toBeNull();
  });
});

describe("transferPageOwnership", () => {
  it("returns the parsed jsonb status on success", async () => {
    rpc.mockResolvedValueOnce({
      data: { status: "ok", user_id: "u2", email: "new@example.com" },
      error: null,
    });

    const result = await transferPageOwnership("page-1", "New@Example.com");

    expect(rpc).toHaveBeenCalledWith("transfer_page_ownership", {
      p_page_id: "page-1",
      p_email: "New@Example.com",
    });
    expect(result).toEqual({ status: "ok", user_id: "u2", email: "new@example.com" });
  });

  it("passes through a user_not_found status", async () => {
    rpc.mockResolvedValueOnce({ data: { status: "user_not_found" }, error: null });
    expect(await transferPageOwnership("page-1", "x@y.com")).toEqual({
      status: "user_not_found",
    });
  });

  it("passes through an already_owner status", async () => {
    rpc.mockResolvedValueOnce({ data: { status: "already_owner" }, error: null });
    expect(await transferPageOwnership("page-1", "x@y.com")).toEqual({
      status: "already_owner",
    });
  });

  it("passes through a slug_conflict status", async () => {
    rpc.mockResolvedValueOnce({ data: { status: "slug_conflict" }, error: null });
    expect(await transferPageOwnership("page-1", "x@y.com")).toEqual({
      status: "slug_conflict",
    });
  });

  it("throws a friendly Error when the RPC errors", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "not authorized" } });
    await expect(transferPageOwnership("page-1", "x@y.com")).rejects.toThrow(
      /Couldn't transfer ownership/,
    );
  });
});
