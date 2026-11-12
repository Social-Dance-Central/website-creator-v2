/**
 * @file attendee-pass.ts
 * @description The signed-in attendee's festival pass (Accounts plugin, festival
 * schema 14): the person the account is linked to — desk code, tickets, wristband —
 * or, before that, the people its email matches. `my_festival_pass()` links the
 * single match on the way (the project decides: it never links by ticket id alone,
 * and never again after an admin unlinked them); `choose_my_ticket()` picks among
 * several; only an admin unlinks (in /manage, schema 17: the attendee has no "Not me");
 * `update_my_profile()` (schema 16) sets the person's public profile (on/off, public
 * name, Instagram); `my_friend_tickets()` / `set_friend_ticket_email()` (schema 18) let a
 * buyer give the other tickets bought with their email to their friends' emails. Calls go through the account's authenticated request
 * (attendee-api.ts), so only a code-verified account session gets an answer.
 * A project before schema 14 has no such functions: `null`, and the app shows no
 * pass. Export-safe and small (it ships in the app's account chunk).
 */

/** One ticket on the pass (never the buyer's or anyone else's details). */
export interface PassTicket {
  source: string;
  external_id: string;
  ticket_type: string | null;
  /** Schema 15: Full pass, Battle pass, … (absent on an older project). */
  pass_kind?: string | null;
  status: "valid" | "void";
}

export interface FestivalPass {
  attendee_id: string;
  /** 7 characters; read out at the desk (`formatRef`). */
  ref: string;
  name: string;
  kind: string;
  /** Schema 15: the person's team, by name (absent on an older project). */
  team?: string | null;
  /** Schema 16: the public profile the wristband's QR code opens (absent on an older project). */
  profile_public?: boolean;
  public_name?: string | null;
  instagram?: string | null;
  /** Schema 16: the person's own points (only they and the organizers see them). */
  points?: number;
  /** Schema 24: the WhatsApp group of the person's own team (null without one). */
  team_group_url?: string | null;
  wristband_id: string | null;
  checked_in_at: string | null;
  link_method: string | null;
  linked_at: string | null;
  tickets: PassTicket[];
}

/** A person the account's email matches (several tickets bought with one email). */
export interface PassCandidate {
  attendee_id: string;
  name: string;
  ticket_types: string[];
}

/** Schema 18: another ticket bought with the account's email (a friend's). */
export interface FriendTicket {
  attendee_id: string;
  name: string;
  ticket_types: string[];
  /** The email the buyer gave it to, or null. */
  email: string | null;
  /** The friend has signed in and the ticket is theirs (the email can no longer change). */
  in_app: boolean;
}

export interface PassState {
  pass: FestivalPass | null;
  candidates: PassCandidate[];
  /** This call linked the account (by its email, just now). */
  newLink: boolean;
}

export class PassApiError extends Error {
  readonly status: number;
  /** The project's reason when it names one (`bad_instagram`, `no_pass`), else "". */
  readonly reason: string;
  constructor(status: number, reason = "") {
    super(`The festival pass call failed (HTTP ${String(status)}${reason ? `, ${reason}` : ""}).`);
    this.name = "PassApiError";
    this.status = status;
    this.reason = reason;
  }
}

/** The slug a schema-14+ function raises as its message (`bad_instagram`). */
function reasonOf(body: unknown): string {
  const message = typeof body === "object" && body !== null ? (body as { message?: unknown }).message : undefined;
  return typeof message === "string" && /^[a-z][a-z_]{2,40}$/.test(message) ? message : "";
}

/** The account's authenticated call (attendee-api.ts `request`). */
type AuthedRequest = (path: string, init?: { method?: string; body?: string }) => Promise<{ status: number; body: unknown }>;

function friendsFrom(body: unknown): FriendTicket[] {
  return Array.isArray(body)
    ? (body as FriendTicket[]).map((f) => ({ ...f, ticket_types: Array.isArray(f.ticket_types) ? f.ticket_types : [], email: f.email ?? null, in_app: (f as { in_app?: unknown }).in_app === true }))
    : [];
}

function stateFrom(body: unknown): PassState {
  const b = (typeof body === "object" && body !== null ? body : {}) as { pass?: unknown; candidates?: unknown; new_link?: unknown };
  const pass = typeof b.pass === "object" && b.pass !== null ? (b.pass as FestivalPass) : null;
  return {
    pass: pass ? { ...pass, tickets: Array.isArray(pass.tickets) ? pass.tickets : [] } : null,
    candidates: Array.isArray(b.candidates) ? (b.candidates as PassCandidate[]) : [],
    newLink: b.new_link === true,
  };
}

export function createPassApi(request: AuthedRequest) {
  /** null = the project has no such function yet (before schema 14). */
  const rpc = async (name: string, args: Record<string, unknown> = {}): Promise<PassState | null> => {
    const { status, body } = await request(`/rest/v1/rpc/${name}`, { method: "POST", body: JSON.stringify(args) });
    if (status === 404) return null;
    if (status < 200 || status >= 300) throw new PassApiError(status, reasonOf(body));
    return stateFrom(body);
  };
  /** null = a project before schema 18. */
  const friendRpc = async (name: string, args: Record<string, unknown> = {}): Promise<FriendTicket[] | null> => {
    const { status, body } = await request(`/rest/v1/rpc/${name}`, { method: "POST", body: JSON.stringify(args) });
    if (status === 404) return null;
    if (status < 200 || status >= 300) throw new PassApiError(status, reasonOf(body));
    return friendsFrom(body);
  };
  return {
    load: () => rpc("my_festival_pass"),
    choose: (attendeeId: string) => rpc("choose_my_ticket", { p_attendee_id: attendeeId }),
    /** Schema 16: switch the public profile on or off, and set its name and Instagram ("" clears them). */
    updateProfile: (profile: { public?: boolean; name: string; instagram: string }) =>
      rpc("update_my_profile", { p_public: profile.public ?? null, p_name: profile.name, p_instagram: profile.instagram }),
    /** Schema 18: the other tickets bought with the account's email ([] before choosing one's own). */
    friends: () => friendRpc("my_friend_tickets"),
    /** Schema 18: give a friend's ticket to their email ("" takes it back); answers the new list. */
    setFriendEmail: (attendeeId: string, email: string) => friendRpc("set_friend_ticket_email", { p_attendee_id: attendeeId, p_email: email.trim() }),
  };
}

export type PassApi = ReturnType<typeof createPassApi>;

/** `K7QX3M9` → `K7Q-X3M9`: easier to read out at the desk. */
export function formatRef(ref: string): string {
  return ref.length === 7 ? `${ref.slice(0, 3)}-${ref.slice(3)}` : ref;
}
