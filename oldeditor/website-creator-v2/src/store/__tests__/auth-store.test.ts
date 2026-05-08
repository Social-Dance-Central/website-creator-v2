import { useAuthStore } from "@/store/auth-store";
import type { User } from "@supabase/supabase-js";

function makeFakeUser(id = "user-1"): User {
  return {
    id,
    email: "test@example.com",
    app_metadata: {},
    user_metadata: {},
    aud: "authenticated",
    created_at: new Date().toISOString(),
  } as User;
}

describe("auth-store", () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
  });

  it("has correct default state", () => {
    const state = useAuthStore.getState();
    expect(state.user).toBeNull();
    expect(state.isLoading).toBe(true);
    expect(state.isAdmin).toBe(false);
    expect(state.isInitialized).toBe(false);
  });

  it("setUser updates the user", () => {
    const user = makeFakeUser();
    useAuthStore.getState().setUser(user);
    expect(useAuthStore.getState().user).toEqual(user);
  });

  it("setUser can clear the user", () => {
    useAuthStore.getState().setUser(makeFakeUser());
    useAuthStore.getState().setUser(null);
    expect(useAuthStore.getState().user).toBeNull();
  });

  it("setInitialized sets isInitialized true and stops loading", () => {
    useAuthStore.getState().setInitialized();
    const state = useAuthStore.getState();
    expect(state.isInitialized).toBe(true);
    expect(state.isLoading).toBe(false);
  });

  it("setAdmin updates isAdmin", () => {
    useAuthStore.getState().setAdmin(true);
    expect(useAuthStore.getState().isAdmin).toBe(true);
  });

  it("reset returns to initial state", () => {
    useAuthStore.getState().setUser(makeFakeUser());
    useAuthStore.getState().setAdmin(true);
    useAuthStore.getState().setInitialized();
    useAuthStore.getState().reset();
    const state = useAuthStore.getState();
    expect(state.user).toBeNull();
    expect(state.isAdmin).toBe(false);
    expect(state.isLoading).toBe(true);
    expect(state.isInitialized).toBe(false);
  });
});
