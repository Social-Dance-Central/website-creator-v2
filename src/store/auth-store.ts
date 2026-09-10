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
