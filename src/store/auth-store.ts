/**
 * @file auth-store.ts
 * @description App-wide zustand singleton for the Supabase session: the current
 * user, whether they are a global admin, and the two-stage loading flags the
 * route guards read (`isLoading` = a check is in flight, `isInitialized` = the
 * first check has completed). Switching or clearing the user also drops the
 * react-query cache, so no tenant's data survives into another session.
 *
 * Consumed by the auth bootstrap in src/pages, the route guards, and any panel
 * that is admin-only. Invariant: `isAdmin` is server-derived — never trust it as
 * an authorization decision, it only decides what chrome to render.
 */

import { queryClient } from "@/lib/query-client";
import { create } from "zustand";
import type { User } from "@supabase/supabase-js";

export interface AuthState {
  user: User | null;
  isAdmin: boolean;
  isLoading: boolean;
  isInitialized: boolean;
}

export interface AuthActions {
  setUser: (user: User | null) => void;
  setAdmin: (isAdmin: boolean) => void;
  setLoading: (isLoading: boolean) => void;
  setInitialized: () => void;
  reset: () => void;
}

export type AuthStore = AuthState & AuthActions;

const initialState: AuthState = {
  user: null,
  isAdmin: false,
  isLoading: true,
  isInitialized: false,
};

export const useAuthStore = create<AuthStore>()((set) => ({
  ...initialState,

  setUser: (user) => {
    if (useAuthStore.getState().user?.id !== user?.id) queryClient.clear();
    set({ user });
  },
  setAdmin: (isAdmin) => {
    set({ isAdmin });
  },
  setLoading: (isLoading) => {
    set({ isLoading });
  },
  setInitialized: () => {
    set({ isInitialized: true, isLoading: false });
  },
  reset: () => {
    queryClient.clear();
    set(initialState);
  },
}));
