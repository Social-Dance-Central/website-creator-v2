/**
 * @file use-attendee-account.ts
 * @description The signed-in attendee account (Accounts plugin) of an account
 * client, as React state: re-renders on every sign-in, sign-out and name change
 * (attendee-account.ts `onChange`). Null on the server and the first client render,
 * so the prerendered HTML and hydration agree. Export-safe.
 */
import { useSyncExternalStore } from "react";
import type { AccountApi, AttendeeAccount } from "@/lib/public/attendee-account";

export function useAttendeeAccount(api: AccountApi | null): AttendeeAccount | null {
  return useSyncExternalStore(
    (onChange) => (api ? api.onChange(onChange) : () => undefined),
    () => api?.account ?? null,
    () => null,
  );
}
