/**
 * @file presence.ts
 * @description Pure, page-level presence helpers (C4d) — who else is on this
 * page, not in-text cursors (rich text is opaque/section-level here, so there
 * is no cursor position to track). Two responsibilities, both plain data-in/
 * data-out with NO Yjs/Hocuspocus/store/Supabase imports, so they're unit
 * testable without a running provider:
 *
 * 1. {@link buildAwarenessIdentity} — derive the LOCAL user's awareness identity
 *    (name + deterministic color) from their Supabase session, once per connect.
 * 2. {@link derivePresenceList} — reduce raw Yjs Awareness states into the
 *    de-duped, self-excluded list of OTHER connected collaborators the UI renders.
 *
 * Guardrail: {@link deriveDisplayName} never surfaces a collaborator's raw email —
 * a `user_metadata` name wins, else only the email's local-part (before `@`).
 */
import { i18nextEditor } from "@/i18n/i18n";

/** Small, chrome-legible avatar palette — 8 hues, distinct at a glance. */
const PRESENCE_COLORS = [
  "#f97316", // orange
  "#22c55e", // green
  "#3b82f6", // blue
  "#ec4899", // pink
  "#a855f7", // purple
  "#14b8a6", // teal
  "#eab308", // yellow
  "#ef4444", // red
] as const;

/**
 * Deterministic hash → a stable palette index for a user id, so the same
 * collaborator always gets the same avatar color across sessions/reconnects.
 */
export function colorForUserId(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  const index = Math.abs(hash) % PRESENCE_COLORS.length;
  return PRESENCE_COLORS[index] as string;
}

/**
 * Display name for a collaborator: prefer a Supabase `user_metadata` name
 * (trimmed, non-empty), else the email's local-part (never the full email —
 * that would leak it to every other collaborator on the page), else "Editor".
 */
export function deriveDisplayName(
  email: string | null | undefined,
  metadataName?: string | null,
): string {
  const trimmedName = metadataName?.trim();
  if (trimmedName) return trimmedName;
  const localPart = email?.split("@")[0]?.trim();
  if (localPart) return localPart;
  return i18nextEditor.t("Editor");
}

/** The local awareness identity, written once per connection. */
export interface AwarenessIdentity {
  id: string;
  name: string;
  color: string;
}

/** Build the local awareness identity from the Supabase session's user fields. */
export function buildAwarenessIdentity(user: {
  id: string;
  email?: string | null;
  name?: string | null;
}): AwarenessIdentity {
  return {
    id: user.id,
    name: deriveDisplayName(user.email, user.name),
    color: colorForUserId(user.id),
  };
}

/** One OTHER connected collaborator, as exposed to the store/UI. */
export interface PresenceUser {
  /** The awareness client id (a connection, not a stable user identity). */
  clientId: number;
  id: string;
  name: string;
  color: string;
}

/** The subset of a raw Yjs Awareness state entry this module reads. */
export interface AwarenessStateEntry {
  clientId: number;
  user?: { id?: unknown; name?: unknown; color?: unknown };
}

/**
 * Reduce raw Yjs Awareness states to the list of OTHER connected users:
 * excludes the local client id, drops entries with no/invalid `user` identity
 * (e.g. a peer that hasn't written its identity yet), and dedupes by user id
 * (the same person open in two tabs shows once). Order = first-seen in the
 * input.
 */
export function derivePresenceList(
  states: readonly AwarenessStateEntry[],
  localClientId: number,
): PresenceUser[] {
  const seen = new Set<string>();
  const result: PresenceUser[] = [];
  for (const state of states) {
    if (state.clientId === localClientId) continue;
    const user = state.user;
    if (!user || typeof user.id !== "string" || user.id.length === 0) continue;
    if (seen.has(user.id)) continue;
    seen.add(user.id);
    result.push({
      clientId: state.clientId,
      id: user.id,
      name: typeof user.name === "string" && user.name.length > 0 ? user.name : i18nextEditor.t("Editor"),
      color:
        typeof user.color === "string" && user.color.length > 0
          ? user.color
          : colorForUserId(user.id),
    });
  }
  return result;
}
