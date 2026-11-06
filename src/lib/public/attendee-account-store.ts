/**
 * @file attendee-account-store.ts
 * @description Where the Accounts plugin remembers the signed-in attendee on the
 * device, and how it is read back: the storage key per festival project and the
 * stored account (id, email, display name). Kept apart from the account client
 * (attendee-account.ts, which owns writing it) so a screen that only needs to know
 * who is signed in — the share dialog prefilling "Your name" — does not pull the
 * client (GoTrue calls, bookmark sync, push) into its bundle. Export-safe.
 */
import { projectKey } from "./app-backend-client";
import type { AppBackendPublic } from "./app-backend-public";
import { browserStorage, readStorageString, type StorageLike } from "../storage";

/** The signed-in attendee account. */
export interface AttendeeAccount {
  userId: string;
  email: string;
  /** "" until the attendee chose one (a new account is asked right after signing in). */
  displayName: string;
}

/** Where this festival project's account is remembered on the device. */
export function attendeeAccountKey(backend: Pick<AppBackendPublic, "url">): string {
  return projectKey("sdc-attendee-account", backend);
}

/** The account stored under `key`, or null (none, or not a stored account). */
export function loadAccount(key: string, storage: StorageLike | null): AttendeeAccount | null {
  try {
    const raw = readStorageString(key, storage);
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    if (!parsed || typeof parsed.userId !== "string" || typeof parsed.email !== "string") return null;
    return { userId: parsed.userId, email: parsed.email, displayName: typeof parsed.displayName === "string" ? parsed.displayName : "" };
  } catch {
    return null;
  }
}

/** The display name of the attendee signed in to `backend` on this device; "" when nobody is or they chose none. */
export function signedInDisplayName(backend: Pick<AppBackendPublic, "url"> | null | undefined, storage: StorageLike | null = browserStorage()): string {
  if (!backend) return "";
  return loadAccount(attendeeAccountKey(backend), storage)?.displayName.trim() ?? "";
}
