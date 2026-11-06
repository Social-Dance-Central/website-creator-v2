import { beforeEach, describe, expect, it, vi } from "vitest";
import { friendlyManageError, violatedConstraint } from "../manage-errors";
import { tm } from "../manage-strings";
import { OrganizerApiError, createOrganizerApi, organizerSessionKey, persistentOrganizerSessionStore, saveOrganizerSession } from "../organizer-api";

const URL_ = "https://abcdefghijklmnopqrst.supabase.co";
const backend = { url: URL_, anonKey: "sb_publishable_anon" };
const json = (body: unknown, status: number) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  localStorage.clear();
  saveOrganizerSession({ accessToken: "tok", refreshToken: "ref", expiresAt: Math.floor(Date.now() / 1000) + 3600, email: "org@fest.test" }, organizerSessionKey(URL_));
});

/** What the real client throws when the project answers like this (PostgREST bodies as Supabase sends them). */
async function thrown(respond: () => Response): Promise<unknown> {
  const api = createOrganizerApi(backend, { fetch: vi.fn(() => Promise.resolve(respond())) as unknown as typeof fetch, sessionStore: persistentOrganizerSessionStore });
  return api.createAttendee({ name: "Ana" }).then(
    () => {
      throw new Error("expected the call to fail");
    },
    (error: unknown) => error,
  );
}

const check = (name: string) => ({ code: "23514", message: `new row for relation "attendees" violates check constraint "${name}"`, details: "Failing row contains (...)." });

describe("friendlyManageError: every backend failure becomes a short sentence, never raw Postgres text", () => {
  const cases: Array<[string, () => Response, string]> = [
    ["duplicate wristband id", () => json({ code: "23505", message: 'duplicate key value violates unique constraint "attendees_wristband_id_key"' }, 409), "errWristbandTaken"],
    ["duplicate ticket id", () => json({ code: "23505", message: 'duplicate key value violates unique constraint "attendees_ticket_id_key"' }, 409), "errTicketTaken"],
    ["duplicate of something else", () => json({ code: "23505", message: 'duplicate key value violates unique constraint "attendees_pkey"' }, 409), "errDuplicate"],
    ["invalid wristband id format", () => json(check("attendees_wristband_id_check"), 400), "errBadWristband"],
    ["invalid email", () => json(check("attendees_email_check"), 400), "errInvalidEmail"],
    ["invalid instagram handle", () => json(check("attendees_instagram_check"), 400), "errInvalidInstagram"],
    ["name empty or too long", () => json(check("attendees_name_check"), 400), "errInvalidName"],
    ["ticket id too long", () => json(check("attendees_ticket_id_check"), 400), "errInvalidTicket"],
    ["notes too long", () => json(check("attendees_notes_check"), 400), "errInvalidNotes"],
    ["any other check constraint", () => json(check("attendees_bio_check"), 400), "errInvalid"],
    ["wrong data type", () => json({ code: "22P02", message: 'invalid input syntax for type uuid: "x"' }, 400), "errInvalid"],
    ["row cap trigger", () => json({ code: "54000", message: "attendees limit reached" }, 500), "errLimit"],
    ["row-level security / not an organizer (42501)", () => json({ code: "42501", message: 'new row violates row-level security policy for table "attendees"' }, 403), "errForbidden"],
    ["expired session", () => json({ code: "PGRST301", message: "JWT expired" }, 401), "errSession"],
    ["rate limit", () => json({ message: "rate limit" }, 429), "errRate"],
    ["statement timeout", () => json({ code: "57014", message: "canceling statement due to statement timeout" }, 500), "errBusy"],
    ["gateway timeout", () => new Response("upstream timed out", { status: 504 }), "errBusy"],
    ["other server error", () => json({ message: "boom" }, 500), "errServer"],
    [
      "no connection / fetch aborted by the 15 s timeout",
      () => {
        throw new TypeError("Failed to fetch");
      },
      "errNetwork",
    ],
  ];

  it.each(cases)("%s", async (_name, respond, key) => {
    const error = await thrown(respond);
    const friendly = friendlyManageError(error);
    expect(friendly.key).toBe(key);
    // The shown text is the translation, in every language, and carries none of the raw backend text.
    for (const lang of ["en", "es", "ca"]) {
      const text = tm(friendly.key, lang, friendly.vars);
      expect(text).not.toMatch(/violates|constraint|relation|PGRST|statement timeout|JWT/);
      expect(text.length).toBeGreaterThan(10);
    }
    // The raw message survives for the collapsible details.
    if (error instanceof OrganizerApiError && error.message) expect(friendly.detail).toContain(error.message);
  });

  it("names who wears a wristband that is already attached to someone else", () => {
    const error = new OrganizerApiError("conflict", 409, "This wristband is already attached to Zed.", "23505", "wristband_taken", { owner: "Zed" });
    const friendly = friendlyManageError(error);
    expect(friendly).toMatchObject({ key: "errWristbandTakenBy", vars: { owner: "Zed" }, detail: "" });
    expect(tm(friendly.key, "es", friendly.vars)).toBe("Esta pulsera ya está asignada a Zed.");
    expect(friendlyManageError(new OrganizerApiError("conflict", 409, "x", "23505", "wristband_taken")).key).toBe("errWristbandTaken");
  });

  it("maps the client's own validation failures by reason, so they translate too", () => {
    const reasons: Array<[string, string]> = [
      ["bad_email", "errBadEmail"],
      ["code_required", "errCodeRequired"],
      ["code_wrong", "errCodeWrong"],
      ["bad_wristband", "errBadWristband"],
      ["attendee_gone", "errAttendeeGone"],
    ];
    for (const [reason, key] of reasons) expect(friendlyManageError(new OrganizerApiError("invalid", 400, "English text", "", reason)).key).toBe(key);
  });

  it("falls back to a generic message for anything else and keeps the original text as detail", () => {
    expect(friendlyManageError(new Error("kaboom"))).toEqual({ key: "errUnknown", detail: "kaboom" });
    expect(friendlyManageError("weird")).toEqual({ key: "errUnknown", detail: "" });
  });

  it("reads the violated constraint out of a Postgres message", () => {
    expect(violatedConstraint('duplicate key value violates unique constraint "attendees_ticket_id_key"')).toBe("attendees_ticket_id_key");
    expect(violatedConstraint("no constraint here")).toBe("");
  });
});
