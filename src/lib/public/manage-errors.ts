/**
 * @file manage-errors.ts
 * @description Turns whatever the `/manage` screens catch into a short message
 * door staff can act on, in the site language, instead of the backend's raw
 * Postgres text ("new row for relation "attendees" violates check constraint
 * …"). `friendlyManageError` picks a translation key (and its placeholder
 * values) from, in order: the client's own stable `reason`, the Postgres /
 * PostgREST `code` plus the violated constraint's name, then the HTTP status
 * and error kind. The raw message stays available as `detail` for a collapsible
 * "Technical details" line. Pure and export-safe.
 *
 * Constraint names follow Postgres' defaults for the inline column checks of
 * supabase-app/migrations/0002_attendees.sql (`attendees_<column>_check`,
 * `attendees_<column>_key` for UNIQUE).
 */
import { OrganizerApiError } from "@/lib/public/organizer-api";
import type { ManageStringKey } from "@/lib/public/manage-strings";

export interface FriendlyError {
  key: ManageStringKey;
  /** Placeholder values for the translated text. */
  vars?: Record<string, string>;
  /** The raw message plus codes, for debugging; empty when there is nothing to add. */
  detail: string;
}

/** The client-raised `reason` ids (organizer-api.ts) and their texts. */
const BY_REASON: Record<string, ManageStringKey> = {
  bad_email: "errBadEmail",
  code_required: "errCodeRequired",
  code_wrong: "errCodeWrong",
  bad_wristband: "errBadWristband",
  attendee_gone: "errAttendeeGone",
  wristband_blocked: "errWristbandBlocked",
  last_admin: "errLastAdmin",
  needs_setup: "errNeedsSetup",
  event_exists: "errEventExists",
  event_has_points: "errEventHasPoints",
  event_gone: "errEventGone",
  bad_name: "errInvalidName",
  already_linked: "errAlreadyLinked",
  ticket_not_shared: "errTicketNotShared",
  announcement_sent: "errAnnSent",
  kind_unsupported: "errAnnOutOfDate",
};

/** Violated `attendees_*_check` constraints, by column. */
const CHECK_BY_COLUMN: Record<string, ManageStringKey> = {
  wristband_id: "errBadWristband",
  email: "errInvalidEmail",
  instagram: "errInvalidInstagram",
  name: "errInvalidName",
  ticket_id: "errInvalidTicket",
  notes: "errInvalidNotes",
};

/** Server-side statuses/codes that clear up by themselves: timeouts, overload, a project that is waking up. */
const BUSY_STATUSES = new Set([408, 425, 502, 503, 504, 520, 521, 522, 523, 524]);
const BUSY_CODES = new Set(["57014", "53300", "53400", "40001", "40P01", "PGRST000", "PGRST001", "PGRST002", "PGRST003"]);

/** The constraint named in a Postgres message (`… violates check constraint "attendees_email_check"`). */
export function violatedConstraint(message: string): string {
  return /constraint "([^"]+)"/.exec(message)?.[1] ?? "";
}

/** `attendees_instagram_check` -> `instagram`; `attendees_ticket_id_key` -> `ticket_id`. */
function constraintColumn(constraint: string): string {
  return /^attendees_(.+)_(?:check|key)$/.exec(constraint)?.[1] ?? "";
}

function detailOf(error: unknown): string {
  if (error instanceof OrganizerApiError) {
    const tags = [error.code, error.status ? `HTTP ${String(error.status)}` : ""].filter(Boolean).join(" · ");
    return [tags && `[${tags}]`, error.message].filter(Boolean).join(" ");
  }
  return error instanceof Error ? error.message : "";
}

function keyFor(error: OrganizerApiError): Pick<FriendlyError, "key" | "vars"> {
  if (error.reason === "wristband_taken") {
    return error.params.owner ? { key: "errWristbandTakenBy", vars: { owner: error.params.owner } } : { key: "errWristbandTaken" };
  }
  const byReason = BY_REASON[error.reason];
  if (byReason) return { key: byReason };

  const { code, status, kind } = error;
  const constraint = violatedConstraint(error.message);
  const column = constraintColumn(constraint);

  if (kind === "network") return { key: "errNetwork" };
  if (code === "42501" || kind === "forbidden") return { key: "errForbidden" };
  if (kind === "auth" || status === 401 || code === "PGRST301" || code === "PGRST303") return { key: "errSession" };
  if (status === 429) return { key: "errRate" };
  if (code === "54000" || /limit reached/i.test(error.message)) return { key: "errLimit" };
  if (code === "23505" || kind === "conflict") {
    if (column === "wristband_id") return { key: "errWristbandTaken" };
    if (column === "ticket_id") return { key: "errTicketTaken" };
    return { key: "errDuplicate" };
  }
  if (code === "23514" || code === "22P02" || code === "22001" || kind === "invalid") {
    return { key: (code === "23514" && CHECK_BY_COLUMN[column]) || "errInvalid" };
  }
  if (BUSY_CODES.has(code) || BUSY_STATUSES.has(status)) return { key: "errBusy" };
  if (status >= 500) return { key: "errServer" };
  return { key: "errUnknown" };
}

export function friendlyManageError(error: unknown): FriendlyError {
  // A client-raised `reason` already is a clean sentence: nothing technical to add.
  const detail = error instanceof OrganizerApiError && error.reason ? "" : detailOf(error);
  if (error instanceof OrganizerApiError) return { ...keyFor(error), detail };
  return { key: "errUnknown", detail };
}
