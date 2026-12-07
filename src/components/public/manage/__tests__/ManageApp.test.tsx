import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ManageApp } from "../ManageApp";
import { SignIn } from "../SignIn";
import {
  OrganizerApiError,
  type Attendee,
  type OrganizerApi,
  type OrganizerRole,
  type OrganizerSession,
  type PointsAward,
  type PointsEvent,
  type ScoreAnswer,
  type ScoredClass,
  type Ticket,
  type WristbandBlock,
} from "@/lib/public/organizer-api";
import { createMemoryManageStore, loadOutbox, saveOutbox, saveSnapshot } from "@/lib/public/manage-sync";
import type { QrScannerOptions } from "@/lib/public/qr-scanner";
import type * as QrScannerModule from "@/lib/public/qr-scanner";
import { chooseThemedOption } from "@/test/themed-select";

// The camera engine is exercised by its own tests; here a scan is "the engine decoded text".
const scanners: QrScannerOptions[] = [];
vi.mock("@/lib/public/qr-scanner", async () => {
  const actual = await vi.importActual<typeof QrScannerModule>("@/lib/public/qr-scanner");
  return {
    ...actual,
    startQrScanner: vi.fn((options: QrScannerOptions) => {
      scanners.push(options);
      options.onStatus?.("scanning");
      return Promise.resolve({ engine: "native" as const, hasTorch: () => true, torchOn: () => false, stop: vi.fn() });
    }),
  };
});

const ID = "7K3M9QX2";
const NEW_ID = "ZZZZZZZF";
const page = { title: "Fest", app_name: "Bachata Beyond", app_mode: true, app_backend_url: "https://abcdefghijklmnopqrst.supabase.co", app_backend_anon_key: "sb_publishable_x" };

function attendee(over: Partial<Attendee> = {}): Attendee {
  return { id: "a1", name: "Ana Dancer", email: "ana@x.test", ticket_id: "TT-1", wristband_id: ID, profile_public: true, photo_url: null, bio: null, instagram: null, website: null, notes: null, wristband_attached_at: null, updated_at: "2026-10-30T00:00:00Z", ...over };
}

function fakeApi(
  initial: OrganizerSession | null,
  rows: Attendee[],
  codes: string[] = [],
  extra: { tickets?: Ticket[]; blocks?: WristbandBlock[]; codeKinds?: Record<string, string>; awards?: PointsAward[]; role?: OrganizerRole; events?: PointsEvent[] } = {},
) {
  let session = initial;
  const awards: PointsAward[] = [...(extra.awards ?? [])];
  const team: { email: string; role: OrganizerRole }[] = [{ email: "org@fest.test", role: "admin" }];
  // The points scanner (schema 21): who scored where, as the project keeps it.
  let classPoints = 15;
  const events: PointsEvent[] = [...(extra.events ?? [])];
  const scored = new Set<string>();
  const totals = new Map<string, number>();
  const score = (code: string, place: string, points: number): ScoreAnswer => {
    const person = rows.find((r) => r.wristband_id === code || r.ref === code);
    if (!person) return { status: "unknown" };
    const key = `${person.id}|${place}`;
    if (scored.has(key)) return { status: "already", name: person.name, points: 0, total: totals.get(person.id) ?? 0 };
    scored.add(key);
    totals.set(person.id, (totals.get(person.id) ?? 0) + points);
    return { status: "scored", name: person.name, team: null, points, total: totals.get(person.id) ?? 0 };
  };
  const listeners = new Set<(s: OrganizerSession | null) => void>();
  const set = (next: OrganizerSession | null) => {
    session = next;
    listeners.forEach((l) => {
      l(next);
    });
  };
  const api = {
    get session() {
      return session;
    },
    onSession: vi.fn((l: (s: OrganizerSession | null) => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    }),
    requestCode: vi.fn(() => Promise.resolve()),
    verifyCode: vi.fn((email: string) => {
      const next = { accessToken: "t", refreshToken: "r", expiresAt: 9e9, email };
      set(next);
      return Promise.resolve(next);
    }),
    signOut: vi.fn(() => {
      set(null);
      return Promise.resolve();
    }),
    listAttendees: vi.fn(() => Promise.resolve(rows)),
    listCodes: vi.fn(() =>
      Promise.resolve([...codes, ...Object.keys(extra.codeKinds ?? {})].map((id) => ({ id, batch: "Batch 1", base_url: "https://social.fest.test", created_at: "", pass_kind: extra.codeKinds?.[id] ?? null }))),
    ),
    createAttendee: vi.fn((input: Partial<Attendee>) => Promise.resolve(attendee({ id: "new", wristband_id: null, ticket_id: null, email: null, ...input }))),
    updateAttendee: vi.fn((id: string, input: Partial<Attendee>) => Promise.resolve(attendee({ ...rows.find((r) => r.id === id), ...input }))),
    deleteAttendee: vi.fn(() => Promise.resolve()),
    addManualTicket: vi.fn((attendeeId: string, input: { externalId: string; passKind: string; ticketType?: string; holderName?: string }) =>
      Promise.resolve<Ticket>({
        id: `m-${attendeeId}`, attendee_id: attendeeId, source: "manual", external_id: input.externalId, order_ref: null, ticket_type: input.ticketType ?? input.passKind,
        holder_name: input.holderName ?? null, holder_email: null, buyer_email: null, match_email: null, status: "valid", missing_since: null,
        email_changed_at: null, updated_at: "2026-11-12T10:00:00Z", pass_kind: input.passKind, buyer_name: null, holder_alias: null,
      }),
    ),
    findByWristband: vi.fn(() => Promise.resolve(null)),
    attachWristband: vi.fn((id: string, wristbandId: string) => Promise.resolve(attendee({ ...rows.find((r) => r.id === id), wristband_id: wristbandId }))),
    detachWristband: vi.fn((id: string) => Promise.resolve(attendee({ ...rows.find((r) => r.id === id), wristband_id: null }))),
    assignWristband: vi.fn((id: string, wristbandId: string) =>
      Promise.resolve(attendee({ ...rows.find((r) => r.id === id), wristband_id: wristbandId, checked_in_at: "2026-11-27T18:00:00Z" })),
    ),
    listTickets: vi.fn(() => Promise.resolve(extra.tickets ?? [])),
    listBlocks: vi.fn(() => Promise.resolve(extra.blocks ?? [])),
    listPointsAwards: vi.fn(() => Promise.resolve([...awards])),
    listPointsAwardsAfter: vi.fn((after: number) => Promise.resolve(awards.filter((a) => a.id > after))),
    listAttendeesChangedSince: vi.fn<(since: string) => Promise<Attendee[]>>(() => Promise.resolve([])),
    listTicketsChangedSince: vi.fn<(since: string) => Promise<Ticket[]>>(() => Promise.resolve([])),
    myRole: vi.fn(() => Promise.resolve(extra.role ?? "admin")),
    listTeam: vi.fn(() => Promise.resolve([...team])),
    setTeamMember: vi.fn((email: string, role: OrganizerRole) => {
      if (role !== "admin" && team.filter((m) => m.role === "admin").length <= 1 && team.find((m) => m.email === email)?.role === "admin") {
        return Promise.reject(new OrganizerApiError("invalid", 400, "last_admin", "23514", "last_admin"));
      }
      const existing = team.find((m) => m.email === email.trim().toLowerCase());
      if (existing) existing.role = role;
      else team.push({ email: email.trim().toLowerCase(), role });
      return Promise.resolve();
    }),
    removeTeamMember: vi.fn((email: string) => {
      team.splice(team.findIndex((m) => m.email === email), 1);
      return Promise.resolve();
    }),
    awardPoints: vi.fn<(attendeeId: string, points: number, reason?: string, clientRef?: string) => Promise<number>>((attendeeId, points, reason) => {
      awards.push({ id: awards.length + 1, attendee_id: attendeeId, points, reason: reason?.trim() || null, created_at: "" });
      return Promise.resolve(awards.filter((x) => x.attendee_id === attendeeId).reduce((sum, x) => sum + x.points, 0));
    }),
    setAssignedEmail: vi.fn((id: string, email: string) => Promise.resolve(attendee({ ...rows.find((r) => r.id === id), assigned_email: email.trim().toLowerCase() || null }))),
    unlinkAccount: vi.fn((id: string) => Promise.resolve(attendee({ ...rows.find((r) => r.id === id), user_id: null }))),
    deletePointsAward: vi.fn((id: number) => {
      awards.splice(awards.findIndex((x) => x.id === id), 1);
      return Promise.resolve();
    }),
    scoreSetup: vi.fn(() => Promise.resolve({ classPoints, events: [...events] })),
    scoreClass: vi.fn<(code: string, cls: ScoredClass, clientRef: string, scannedAt?: string) => Promise<ScoreAnswer>>((code, cls, _clientRef, scannedAt) => {
      // Schema 22: only within 20 minutes of the class's start.
      const at = Date.parse(scannedAt ?? new Date().toISOString());
      if (Math.abs(at - Date.parse(cls.start)) > 20 * 60_000) return Promise.resolve({ status: "closed" as const, name: "Someone", points: 0 });
      return Promise.resolve(score(code, cls.sessionRef, classPoints));
    }),
    scoreEvent: vi.fn<(code: string, eventId: string, clientRef: string) => Promise<ScoreAnswer>>((code, eventId) => Promise.resolve(score(code, eventId, events.find((e) => e.id === eventId)?.points ?? 0))),
    setClassPoints: vi.fn((points: number) => {
      classPoints = points;
      return Promise.resolve(points);
    }),
    savePointsEvent: vi.fn((input: { name: string; points: number }) => {
      const saved = { id: `e${String(events.length + 1)}`, name: input.name.trim(), points: input.points };
      events.push(saved);
      return Promise.resolve(saved);
    }),
    removePointsEvent: vi.fn(() => Promise.resolve()),
  };
  return api as unknown as OrganizerApi & typeof api;
}

const signed: OrganizerSession = { accessToken: "t", refreshToken: "r", expiresAt: 9e9, email: "org@fest.test" };

beforeEach(() => {
  scanners.length = 0;
  localStorage.clear();
});
afterEach(() => {
  vi.clearAllMocks();
});

describe("ManageApp", () => {
  it("explains when the app has no backend", async () => {
    render(<ManageApp page={{ title: "Fest", app_mode: true }} />);
    expect(await screen.findByText("This app has no backend yet.")).toBeInTheDocument();
  });

  it("signs an organizer in with an emailed code", async () => {
    const api = fakeApi(null, []);
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await user.type(await screen.findByLabelText("Email"), "Org@Fest.test");
    // The session lasts the page: the sign-in says so up front.
    expect(screen.getByTestId("sign-in-memory-note")).toHaveTextContent("after a reload or when you come back, sign in again with a new code");
    await user.click(screen.getByRole("button", { name: "Send code" }));
    expect(api.requestCode).toHaveBeenCalledWith("Org@Fest.test");
    expect(await screen.findByTestId("link-instead-of-code")).toHaveTextContent("Magic Link and Confirm signup");
    await user.type(await screen.findByLabelText("Code"), "123456");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(api.verifyCode).toHaveBeenCalledWith("Org@Fest.test", "123456");
    expect(await screen.findByRole("button", { name: /Start camera/ })).toBeInTheDocument();
    expect(api.listAttendees).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: /Sign out/ }));
    expect(await screen.findByLabelText("Email")).toBeInTheDocument();
  });

  it("shows sign-in errors from the backend", async () => {
    const api = fakeApi(null, []);
    api.requestCode.mockRejectedValueOnce(new OrganizerApiError("server", 429, "Too many attempts. Wait a moment and try again."));
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await user.type(await screen.findByLabelText("Email"), "org@fest.test");
    await user.click(screen.getByRole("button", { name: "Send code" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many attempts");
  });

  it("resolves a scanned profile link against the loaded list: an attached wristband names the wearer", async () => {
    const api = fakeApi(signed, [attendee()]);
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Start camera/ }));
    await waitFor(() => {
      expect(scanners).toHaveLength(1);
    });
    act(() => {
      scanners[0]?.onResult({ text: `HTTPS://SOCIAL.BACHATABEYOND.COM/${ID}`, at: 1, engine: "native" });
    });
    const result = await screen.findByTestId("scan-result");
    expect(result).toHaveTextContent("Ana Dancer");
    expect(result).toHaveTextContent("Wristband already attached");
    expect(result).toHaveTextContent("Ticket TT-1");
    expect(api.assignWristband).not.toHaveBeenCalled();
  });

  it("attaches a new wristband to a chosen attendee, then reports the attach", async () => {
    const api = fakeApi(signed, [attendee(), attendee({ id: "a2", name: "Bea Follower", ticket_id: "TT-2", wristband_id: null, email: null })]);
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await screen.findByRole("button", { name: /Start camera/ });
    await user.type(screen.getByLabelText("Wristband code"), ` ${NEW_ID.toLowerCase()} `);
    await user.click(screen.getByRole("button", { name: "Look up" }));
    const result = await screen.findByTestId("scan-result");
    expect(result).toHaveTextContent(`New wristband ${NEW_ID}`);
    // Unattached attendees are offered first.
    const list = within(result).getByRole("list");
    expect(within(list).getAllByRole("button")).toHaveLength(1);
    expect(list).toHaveTextContent("Bea Follower");
    await user.type(within(result).getByLabelText("Find attendee"), "ana");
    expect(within(result).getByRole("list")).toHaveTextContent("Ana Dancer");
    expect(within(result).getByRole("list")).toHaveTextContent(`has ${ID}`);
    await user.clear(within(result).getByLabelText("Find attendee"));
    await user.click(within(result).getByRole("button", { name: /Bea Follower/ }));
    await waitFor(() => { expect(api.assignWristband).toHaveBeenCalledWith("a2", NEW_ID, {}); });
    expect(await screen.findByText("Bea Follower")).toBeInTheDocument();
    expect(screen.getByTestId("scan-result")).toHaveTextContent("Wristband attached");
    // The list now knows the wearer: scanning again resolves locally.
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.type(screen.getByLabelText("Wristband code"), NEW_ID);
    await user.click(screen.getByRole("button", { name: "Look up" }));
    expect(await screen.findByTestId("scan-result")).toHaveTextContent("Wristband already attached");
  });

  it("surfaces a conflict when the wristband is already on someone else", async () => {
    const api = fakeApi(signed, [attendee({ wristband_id: null })]);
    api.assignWristband.mockRejectedValueOnce(new OrganizerApiError("conflict", 409, "This wristband is already attached to Zed.", "23505", "wristband_taken", { owner: "Zed" }));
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await screen.findByRole("button", { name: /Start camera/ });
    await user.type(screen.getByLabelText("Wristband code"), NEW_ID);
    await user.click(screen.getByRole("button", { name: "Look up" }));
    await user.click(await within(await screen.findByTestId("scan-result")).findByRole("button", { name: /Ana Dancer/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already attached to Zed");
  });

  it("creates a new attendee straight from a scan", async () => {
    const api = fakeApi(signed, []);
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await screen.findByRole("button", { name: /Start camera/ });
    await user.type(screen.getByLabelText("Wristband code"), NEW_ID);
    await user.click(screen.getByRole("button", { name: "Look up" }));
    const result = await screen.findByTestId("scan-result");
    await user.click(within(result).getByRole("button", { name: "New attendee" }));
    await user.type(within(result).getByLabelText("Name"), "Carla");
    await user.type(within(result).getByLabelText("Ticket id"), "TT-9");
    await user.click(within(result).getByRole("button", { name: "Add and attach" }));
    expect(api.createAttendee).toHaveBeenCalledWith({ name: "Carla", ticket_id: "TT-9", wristband_id: NEW_ID });
    expect(await screen.findByText("Carla")).toBeInTheDocument();
  });

  it("flags a valid code that is not from any generated batch, but still allows attaching it", async () => {
    const api = fakeApi(signed, [attendee({ wristband_id: null })], [ID]);
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await screen.findByRole("button", { name: /Start camera/ });
    await waitFor(() => { expect(api.listCodes).toHaveBeenCalled(); });
    await user.type(screen.getByLabelText("Wristband code"), NEW_ID);
    await user.click(screen.getByRole("button", { name: "Look up" }));
    const result = await screen.findByTestId("scan-result");
    expect(within(result).getByRole("alert")).toHaveTextContent("isn't from any of your printed batches");
    expect(within(result).getByRole("button", { name: /Ana Dancer/ })).toBeEnabled();
  });

  it("does not flag codes from a generated batch, nor anything when no batch exists", async () => {
    const api = fakeApi(signed, [attendee({ wristband_id: null })], [NEW_ID]);
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await screen.findByRole("button", { name: /Start camera/ });
    await waitFor(() => { expect(api.listCodes).toHaveBeenCalled(); });
    await user.type(screen.getByLabelText("Wristband code"), NEW_ID);
    await user.click(screen.getByRole("button", { name: "Look up" }));
    expect(within(await screen.findByTestId("scan-result")).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("rejects text that is not a wristband code", async () => {
    const api = fakeApi(signed, []);
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await screen.findByRole("button", { name: /Start camera/ });
    await user.type(screen.getByLabelText("Wristband code"), "WIFI:S:fest;;");
    await user.click(screen.getByRole("button", { name: "Look up" }));
    expect(await screen.findByTestId("scan-result")).toHaveTextContent("Not a wristband or ticket code");
  });

  it("lists, searches, adds and edits attendees", async () => {
    const api = fakeApi(signed, [attendee(), attendee({ id: "a2", name: "Bea Follower", ticket_id: "TT-2", wristband_id: null, email: null, profile_public: false })]);
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Attendees/ }));
    expect(await screen.findByText("2 attendees · 1 with a wristband")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Search attendees"), "tt-2");
    expect(screen.queryByText("Ana Dancer")).not.toBeInTheDocument();
    expect(screen.getByText("Bea Follower")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Bea Follower/ }));
    // The person opens first (entrance flow); the form is one tap away.
    await user.click(screen.getByRole("button", { name: "Edit details" }));
    // Organizers cannot make a profile public: read-only status, no checkbox.
    expect(screen.getByTestId("att-profile-status")).toHaveTextContent("Profile: Private — the attendee can make it public once attendee sign-in is available.");
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Wristband code"), "bad code");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("not valid");
    await user.clear(screen.getByLabelText("Wristband code"));
    await user.type(screen.getByLabelText("Wristband code"), NEW_ID.toLowerCase());
    await user.type(screen.getByLabelText("Instagram"), "@bea");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(api.updateAttendee).toHaveBeenCalled();
    });
    expect(api.updateAttendee.mock.calls[0]?.[1]).toMatchObject({ wristband_id: NEW_ID, instagram: "@bea" });
    expect(api.updateAttendee.mock.calls[0]?.[1]).not.toHaveProperty("profile_public");
    expect(await screen.findByText(NEW_ID)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(screen.getByRole("button", { name: /Add/ }));
    await user.type(screen.getByLabelText("Name"), "Dani");
    await user.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => {
      expect(api.createAttendee).toHaveBeenCalled();
    });
    expect(api.createAttendee.mock.calls[0]?.[0]).toMatchObject({ name: "Dani", wristband_id: null });
    expect(api.createAttendee.mock.calls[0]?.[0]).not.toHaveProperty("profile_public");
  });

  it("tells an organizer who is not listed why the list is empty", async () => {
    const api = fakeApi(signed, []);
    render(<ManageApp page={page} api={api} />);
    expect(await screen.findByText(/check that org@fest.test is listed as an organizer/)).toBeInTheDocument();
  });

  it("offers to retry when the list cannot be loaded", async () => {
    const api = fakeApi(signed, []);
    api.listAttendees.mockRejectedValueOnce(new OrganizerApiError("network", 0, "No connection."));
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("No connection.");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(api.listAttendees).toHaveBeenCalledTimes(2);
    });
  });
});

describe("ManageApp in the site language", () => {
  const spanish = { ...page, default_language: "es", enabled_languages: ["es"] };
  const catalan = { ...page, default_language: "ca", enabled_languages: ["ca"] };

  it("renders the sign-in in Spanish when the site language is Spanish", async () => {
    render(<ManageApp page={spanish} api={fakeApi(null, [])} />);
    expect(await screen.findByRole("heading", { name: "Acceso de organizadores" })).toBeInTheDocument();
    expect(screen.getByLabelText("Correo electrónico")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enviar código" })).toBeInTheDocument();
    expect(screen.getByTestId("sign-in-memory-note")).toHaveTextContent("inicia sesión de nuevo con otro código");
    expect(screen.getByText("Gestión")).toBeInTheDocument();
    expect(screen.queryByText("Organizer sign-in")).not.toBeInTheDocument();
  });

  it("renders the signed-in workspace in Spanish: tabs, scan, results and the attendee list", async () => {
    const api = fakeApi(signed, [attendee(), attendee({ id: "a2", name: "Bea Follower", ticket_id: "TT-2", wristband_id: null, email: null })]);
    const user = userEvent.setup();
    render(<ManageApp page={spanish} api={api} />);
    expect(await screen.findByRole("button", { name: /Activar la cámara/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Cerrar la sesión de org@fest.test/ })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Código de la pulsera"), NEW_ID);
    await user.click(screen.getByRole("button", { name: "Buscar" }));
    const result = await screen.findByTestId("scan-result");
    expect(result).toHaveTextContent(`Pulsera nueva ${NEW_ID}`);
    expect(result).toHaveTextContent("¿Quién la lleva?");
    expect(within(result).getByLabelText("Buscar asistente")).toBeInTheDocument();
    await user.click(within(result).getByRole("button", { name: /Bea Follower/ }));
    expect(await screen.findByTestId("scan-result")).toHaveTextContent("Pulsera asignada");
    await user.click(screen.getByRole("button", { name: "Cerrar" }));
    await user.click(screen.getByRole("button", { name: /Asistentes/ }));
    expect(await screen.findByText("2 asistentes · 2 con pulsera")).toBeInTheDocument();
    expect(screen.getByLabelText("Buscar asistentes")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Ana Dancer/ }));
    expect(screen.getByRole("heading", { name: "Ana Dancer" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Editar datos" }));
    expect(screen.getByRole("heading", { name: "Editar asistente" })).toBeInTheDocument();
    expect(screen.getByTestId("att-profile-status")).toHaveTextContent("Perfil: Público");
  });

  it("renders in Catalan, and falls back to English for a language without a translation", async () => {
    const { unmount } = render(<ManageApp page={catalan} api={fakeApi(signed, [])} />);
    expect(await screen.findByRole("button", { name: /Activa la càmera/ })).toBeInTheDocument();
    expect(await screen.findByText(/Encara no hi ha assistents/)).toBeInTheDocument();
    unmount();
    render(<ManageApp page={{ ...page, default_language: "sw", enabled_languages: ["sw"] }} api={fakeApi(signed, [])} />);
    expect(await screen.findByRole("button", { name: /Start camera/ })).toBeInTheDocument();
  });

  it("translates the no-backend notice", async () => {
    render(<ManageApp page={{ title: "Fest", app_mode: true, default_language: "es", enabled_languages: ["es"] }} />);
    expect(await screen.findByText("Esta app aún no tiene backend.")).toBeInTheDocument();
  });
});

describe("ManageApp friendly errors", () => {
  const spanish = { ...page, default_language: "es", enabled_languages: ["es"] };
  const RAW_TICKET = 'duplicate key value violates unique constraint "attendees_ticket_id_key"';

  async function openNewAttendeeForm(api: ReturnType<typeof fakeApi>, p: typeof page, button = /Attendees/) {
    const user = userEvent.setup();
    render(<ManageApp page={p} api={api} />);
    await user.click(await screen.findByRole("button", { name: button }));
    await user.click(await screen.findByRole("button", { name: /^(Add|Añadir)/ }));
    return user;
  }

  it("shows a short sentence for a Postgres constraint error and keeps the raw text in collapsed details", async () => {
    const api = fakeApi(signed, []);
    api.createAttendee.mockRejectedValueOnce(new OrganizerApiError("conflict", 409, RAW_TICKET, "23505"));
    const user = await openNewAttendeeForm(api, page);
    await user.type(screen.getByLabelText("Name"), "Dani");
    await user.click(screen.getByRole("button", { name: "Add" }));
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Another attendee already has that ticket id.")).toBeInTheDocument();
    // The raw message is only inside a closed <details>.
    const raw = within(alert).getByText(new RegExp(RAW_TICKET));
    const details = raw.closest("details");
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute("open");
    expect(within(alert).getByText("Technical details")).toBeInTheDocument();
  });

  it("translates the friendly error to the site language", async () => {
    const api = fakeApi(signed, []);
    api.createAttendee.mockRejectedValueOnce(new OrganizerApiError("conflict", 409, RAW_TICKET, "23505"));
    const user = await openNewAttendeeForm(api, spanish, /Asistentes/);
    await user.type(screen.getByLabelText("Nombre"), "Dani");
    await user.click(screen.getByRole("button", { name: "Añadir" }));
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Otro asistente ya tiene ese id de entrada.")).toBeInTheDocument();
    expect(within(alert).getByText("Detalles técnicos")).toBeInTheDocument();
  });

  it.each([
    ["a duplicate wristband id", new OrganizerApiError("conflict", 409, 'duplicate key value violates unique constraint "attendees_wristband_id_key"', "23505"), "This wristband is already attached to another attendee."],
    ["an invalid id format", new OrganizerApiError("invalid", 400, 'new row for relation "attendees" violates check constraint "attendees_wristband_id_check"', "23514"), "That wristband code is not valid. Check it and try again."],
    ["an invalid email", new OrganizerApiError("invalid", 400, 'new row for relation "attendees" violates check constraint "attendees_email_check"', "23514"), "That email address is not valid."],
    ["a row cap", new OrganizerApiError("server", 500, "attendees limit reached", "54000"), "The limit for this list has been reached. Remove something before adding more."],
    ["a permission error (42501)", new OrganizerApiError("forbidden", 403, 'new row violates row-level security policy for table "attendees"', "42501"), "This email is not an organizer of this app."],
    ["a network failure or timeout", new OrganizerApiError("network", 0, "No connection. Check the wifi or mobile data and try again."), "No connection. Check the wifi or mobile data and try again."],
    ["a statement timeout", new OrganizerApiError("server", 500, "canceling statement due to statement timeout", "57014"), "The server is busy or took too long to answer. Try again in a moment."],
    ["an unexpected error", new Error("TypeError: x is undefined"), "Something went wrong. Try again."],
  ])("maps %s to a friendly message", async (_name, failure, friendly) => {
    const api = fakeApi(signed, [attendee({ wristband_id: null })]);
    api.createAttendee.mockRejectedValueOnce(failure);
    const user = await openNewAttendeeForm(api, page);
    await user.type(screen.getByLabelText("Name"), "Dani");
    await user.click(screen.getByRole("button", { name: "Add" }));
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText(friendly)).toBeInTheDocument();
    // Never the raw backend sentence as the visible message.
    expect(alert.querySelector("p")?.textContent).toBe(friendly);
  });

  it("names the current wearer when the wristband is already taken, in Spanish", async () => {
    const api = fakeApi(signed, [attendee({ wristband_id: null })]);
    api.assignWristband.mockRejectedValueOnce(new OrganizerApiError("conflict", 409, "This wristband is already attached to Zed.", "23505", "wristband_taken", { owner: "Zed" }));
    const user = userEvent.setup();
    render(<ManageApp page={spanish} api={api} />);
    await screen.findByRole("button", { name: /Activar la cámara/ });
    await user.type(screen.getByLabelText("Código de la pulsera"), NEW_ID);
    await user.click(screen.getByRole("button", { name: "Buscar" }));
    await user.click(await within(await screen.findByTestId("scan-result")).findByRole("button", { name: /Ana Dancer/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Esta pulsera ya está asignada a Zed.");
  });

  it("translates the sign-in and load failures too", async () => {
    const api = fakeApi(null, []);
    api.requestCode.mockRejectedValueOnce(new OrganizerApiError("server", 429, "Too many attempts. Wait a moment and try again."));
    const user = userEvent.setup();
    render(<ManageApp page={spanish} api={api} />);
    await user.type(await screen.findByLabelText("Correo electrónico"), "org@fest.test");
    await user.click(screen.getByRole("button", { name: "Enviar código" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Demasiados intentos. Espera un momento y vuelve a intentarlo.");
  });

  it("translates a list that cannot be loaded and offers the retry", async () => {
    const api = fakeApi(signed, []);
    api.listAttendees.mockRejectedValueOnce(new OrganizerApiError("network", 0, "No connection."));
    render(<ManageApp page={spanish} api={api} />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Sin conexión. Revisa el wifi o los datos móviles y vuelve a intentarlo.");
    expect(within(alert).getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });
});

describe("ManageApp: one person, their tickets and wristband (schema 14)", () => {
  const ticket = (over: Partial<Ticket>): Ticket => ({
    id: "t1", attendee_id: "a2", source: "tickettailor", external_id: "TT-77", order_ref: null, ticket_type: "Full pass", holder_name: null,
    holder_email: null, buyer_email: null, match_email: null, status: "valid", missing_since: null, email_changed_at: null, ...over,
  });
  const people = () => [
    attendee({ ref: "K7QX3M9", kind: "ticket", user_id: "u1", checked_in_at: "2026-11-27T18:00:00Z" }),
    attendee({ id: "a2", name: "Bea Follower", ticket_id: null, wristband_id: null, email: null, ref: "B3AF0WX", kind: "ticket", user_id: null, checked_in_at: null, assigned_email: "bea@friend.test" }),
  ];
  const tickets = [
    ticket({}),
    ticket({ id: "t2", external_id: "TT-78", ticket_type: "Day pass", status: "void" }),
    ticket({ id: "t3", external_id: "TT-79", ticket_type: "Party add-on", missing_since: "2026-11-20T00:00:00Z" }),
  ];

  it("finds a person by ticket id or desk code and attaches their first wristband", async () => {
    const api = fakeApi(signed, people(), [], { tickets });
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Attendees/ }));
    await screen.findByText("Bea Follower");
    await user.type(screen.getByLabelText("Search attendees"), "tt-79");
    expect(screen.queryByText("Ana Dancer")).not.toBeInTheDocument();
    await user.clear(screen.getByLabelText("Search attendees"));
    await user.type(screen.getByLabelText("Search attendees"), "b3a-f0wx");
    expect(screen.queryByText("Ana Dancer")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Bea Follower/ })).toHaveTextContent("B3A-F0WX · Full pass, Party add-on");
    await user.click(screen.getByRole("button", { name: /Bea Follower/ }));

    const detail = screen.getByTestId("attendee-detail");
    expect(detail).toHaveTextContent("Code B3A-F0WX · Ticket holder");
    expect(detail).toHaveTextContent("Not checked in");
    expect(detail).toHaveTextContent("No app account");
    expect(within(detail).getByTestId("detail-given-to")).toHaveTextContent("Ticket given to bea@friend.test");
    const ticketList = within(detail).getByRole("list", { name: "Tickets" });
    expect(ticketList).toHaveTextContent("Day pass · TT-78 · cancelled");
    expect(ticketList).toHaveTextContent("Party add-on · TT-79 · not in the latest list");

    await user.click(within(detail).getByRole("button", { name: /Attach a wristband/ }));
    expect(within(detail).queryByRole("group", { name: "Why is it replaced?" })).not.toBeInTheDocument();
    await user.type(within(detail).getByLabelText("Wristband code"), NEW_ID.toLowerCase());
    await user.click(within(detail).getByRole("button", { name: "Attach" }));
    await waitFor(() => { expect(api.assignWristband).toHaveBeenCalledWith("a2", NEW_ID, {}); });
    expect(await within(detail).findByTestId("detail-wristband")).toHaveTextContent(`${NEW_ID}Wristband attached`);
    expect(detail).toHaveTextContent("Checked in");
  });

  it("replaces a lost wristband with a reason", async () => {
    const api = fakeApi(signed, people(), [], { tickets });
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Attendees/ }));
    await user.click(await screen.findByRole("button", { name: /Ana Dancer/ }));
    const detail = screen.getByTestId("attendee-detail");
    expect(detail).toHaveTextContent("App account linked");
    await user.click(within(detail).getByRole("button", { name: /Replace the wristband/ }));
    const why = within(detail).getByRole("group", { name: "Why is it replaced?" });
    expect(within(why).getByRole("radio", { name: "Lost" })).toBeChecked();
    await user.click(within(why).getByRole("radio", { name: "Damaged" }));
    await user.type(within(detail).getByLabelText("Wristband code"), NEW_ID);
    await user.click(within(detail).getByRole("button", { name: "Attach" }));
    expect(api.assignWristband).toHaveBeenCalledWith("a1", NEW_ID, { replaceReason: "damaged" });
  });

  it("says why a blocked band can't be attached", async () => {
    const api = fakeApi(signed, people(), [], { tickets });
    api.assignWristband.mockRejectedValueOnce(new OrganizerApiError("invalid", 400, "wristband_blocked", "23514", "wristband_blocked", { detail: "lost" }));
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Attendees/ }));
    await user.click(await screen.findByRole("button", { name: /Bea Follower/ }));
    await user.click(screen.getByRole("button", { name: /Attach a wristband/ }));
    await user.type(screen.getByLabelText("Wristband code"), NEW_ID);
    await user.click(screen.getByRole("button", { name: "Attach" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("reported lost or damaged, so it is blocked");
  });

  it("opens the person from their app's pass QR, ready to attach the wristband", async () => {
    const api = fakeApi(signed, people(), [], { tickets });
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Start camera/ }));
    await waitFor(() => {
      expect(scanners).toHaveLength(1);
    });
    act(() => {
      scanners[0]?.onResult({ text: "PASS:B3AF0WX", at: 1, engine: "native" });
    });
    const detail = await screen.findByTestId("attendee-detail");
    expect(detail).toHaveTextContent("Bea Follower");
    await user.click(within(detail).getByRole("button", { name: /Attach a wristband/ }));
    await user.type(within(detail).getByLabelText("Wristband code"), NEW_ID);
    await user.click(within(detail).getByRole("button", { name: "Attach" }));
    expect(api.assignWristband).toHaveBeenCalledWith("a2", NEW_ID, {});
    expect(await within(detail).findByTestId("detail-wristband")).toHaveTextContent(`${NEW_ID}Wristband attached`);
    await user.click(within(detail).getByRole("button", { name: "Back" }));
    expect(screen.queryByTestId("attendee-detail")).not.toBeInTheDocument();
    // A desk code typed by hand finds the person too: Ana already wears a band, so that comes first.
    await user.type(screen.getByLabelText("Wristband code"), "k7q-x3m9");
    await user.click(screen.getByRole("button", { name: "Look up" }));
    expect(within(await screen.findByTestId("scan-result")).getByRole("alert")).toHaveTextContent(`Already in: Ana DancerWears wristband ${ID} since`);
    await user.click(screen.getByRole("button", { name: "Open Ana Dancer" }));
    expect(await screen.findByTestId("attendee-detail")).toHaveTextContent("Ana Dancer");
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.type(screen.getByLabelText("Wristband code"), "PASS:ZZZZZZZ");
    await user.click(screen.getByRole("button", { name: "Look up" }));
    expect(await screen.findByTestId("scan-result")).toHaveTextContent("No one on the list has pass ZZZ-ZZZZ");
  });

  it("opens the holder from a scanned ticket code and flags a cancelled ticket", async () => {
    const api = fakeApi(signed, people(), [], { tickets });
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Start camera/ }));
    await waitFor(() => {
      expect(scanners).toHaveLength(1);
    });
    // A Ticket Tailor QR holds just the ticket code.
    act(() => {
      scanners[0]?.onResult({ text: "TT-77", at: 1, engine: "native" });
    });
    expect(await screen.findByTestId("attendee-detail")).toHaveTextContent("Bea Follower");
    await user.click(screen.getByRole("button", { name: "Back" }));
    // Typed loosely (case, no hyphen) it is found too; a cancelled ticket says so.
    await user.type(screen.getByLabelText("Wristband code"), "tt79");
    await user.click(screen.getByRole("button", { name: "Look up" }));
    expect(await screen.findByTestId("attendee-detail")).toHaveTextContent("Bea Follower");
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.type(screen.getByLabelText("Wristband code"), "TT-78");
    await user.click(screen.getByRole("button", { name: "Look up" }));
    const result = await screen.findByTestId("scan-result");
    expect(within(result).getByRole("alert")).toHaveTextContent("Ticket TT-78 is cancelledBea Follower");
  });

  describe("slow internet at the door", () => {
    const backendUrl = page.app_backend_url;
    const scanCode = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
      await user.clear(screen.getByLabelText("Wristband code"));
      await user.type(screen.getByLabelText("Wristband code"), code);
      await user.click(screen.getByRole("button", { name: "Look up" }));
      return screen.findByTestId("scan-result");
    };

    it("opens with the list kept on the phone while the fresh one downloads", async () => {
      const api = fakeApi(signed, people(), [], { tickets });
      api.listAttendees.mockReturnValue(new Promise(() => undefined));
      const store = createMemoryManageStore();
      const kept = { role: "admin" as const, attendees: [attendee({ id: "a9", name: "Kept Person", wristband_id: null })], tickets: [], codes: [], blocks: [], awards: [] };
      saveSnapshot(store, backendUrl, signed.email, kept, "2026-11-27T17:30:00Z");
      const user = userEvent.setup();
      render(<ManageApp page={page} api={api} deviceStore={store} />);
      await user.click(await screen.findByRole("button", { name: /Attendees/ }));
      expect(await screen.findByRole("button", { name: /Kept Person/ })).toBeInTheDocument();
      expect(screen.getByTestId("sync-status")).toHaveTextContent("List updated at");
    });

    it("never shows another organizer's kept list", async () => {
      const api = fakeApi(signed, people(), [], { tickets });
      api.listAttendees.mockReturnValue(new Promise(() => undefined));
      const store = createMemoryManageStore();
      saveSnapshot(store, backendUrl, "someone@else.test", { role: "admin", attendees: [attendee({ id: "a9", name: "Kept Person" })], tickets: [], codes: [], blocks: [], awards: [] }, "2026-11-27T17:30:00Z");
      const user = userEvent.setup();
      render(<ManageApp page={page} api={api} deviceStore={store} />);
      await user.click(await screen.findByRole("button", { name: /Attendees/ }));
      expect(screen.queryByRole("button", { name: /Kept Person/ })).not.toBeInTheDocument();
    });

    it("attaches at once, keeps the band in the queue while the project does not answer, and sends it when back", async () => {
      const api = fakeApi(signed, people(), [], { tickets });
      api.assignWristband.mockRejectedValueOnce(new OrganizerApiError("network", 0, "No connection."));
      const store = createMemoryManageStore();
      const user = userEvent.setup();
      render(<ManageApp page={page} api={api} deviceStore={store} />);
      await screen.findByRole("button", { name: /Start camera/ });
      await user.click(within(await scanCode(user, NEW_ID)).getByRole("button", { name: /Bea Follower/ }));
      expect(screen.getByTestId("scan-result")).toHaveTextContent("Wristband attached");
      expect(await screen.findByTestId("sync-status")).toHaveTextContent("Not sent yet, trying again. Changes waiting: 1");
      expect(loadOutbox(store, backendUrl)).toMatchObject([{ kind: "assign", attendeeId: "a2", wristbandId: NEW_ID }]);
      // Already known here: the band answers as worn, the ticket as used.
      await user.click(screen.getByRole("button", { name: "Close" }));
      expect(await scanCode(user, NEW_ID)).toHaveTextContent("Wristband already attached");
      await user.click(screen.getByRole("button", { name: "Close" }));
      expect(within(await scanCode(user, "TT-77")).getByRole("alert")).toHaveTextContent("Already in: Bea Follower");
      // The connection is back: sent, and the queue is empty.
      act(() => {
        window.dispatchEvent(new Event("online"));
      });
      await waitFor(() => { expect(api.assignWristband).toHaveBeenCalledTimes(2); });
      await waitFor(() => { expect(screen.getByTestId("sync-status")).toHaveTextContent("List updated at"); });
      expect(loadOutbox(store, backendUrl)).toEqual([]);
    });

    it("lists a band the project refused, and the list goes back to the project's answer", async () => {
      const api = fakeApi(signed, people(), [], { tickets });
      api.assignWristband.mockRejectedValueOnce(new OrganizerApiError("conflict", 409, "wristband_taken", "23505", "wristband_taken", { owner: "Cara Lead" }));
      const user = userEvent.setup();
      render(<ManageApp page={page} api={api} deviceStore={createMemoryManageStore()} />);
      await screen.findByRole("button", { name: /Start camera/ });
      await user.click(within(await scanCode(user, NEW_ID)).getByRole("button", { name: /Bea Follower/ }));
      const failure = await screen.findByTestId("sync-failure");
      expect(failure).toHaveTextContent(`Not saved: wristband ${NEW_ID} for Bea Follower`);
      expect(failure).toHaveTextContent("Cara Lead");
      await user.click(within(screen.getByTestId("scan-result")).getByRole("button", { name: "Close" }));
      expect(await scanCode(user, NEW_ID)).toHaveTextContent(`New wristband ${NEW_ID}`);
      await user.click(within(failure).getByRole("button", { name: "Close" }));
      expect(screen.queryByTestId("sync-failure")).not.toBeInTheDocument();
    });

    it("learns within seconds that another phone used a ticket", async () => {
      const api = fakeApi(signed, people(), [], { tickets });
      const user = userEvent.setup();
      render(<ManageApp page={page} api={api} deviceStore={createMemoryManageStore()} />);
      await screen.findByRole("button", { name: /Start camera/ });
      await waitFor(() => { expect(api.listAttendees).toHaveBeenCalled(); });
      api.listAttendeesChangedSince.mockResolvedValueOnce([
        attendee({ id: "a2", name: "Bea Follower", ticket_id: null, wristband_id: NEW_ID, email: null, ref: "B3AF0WX", kind: "ticket", wristband_attached_at: "2026-11-27T18:05:00Z", checked_in_at: "2026-11-27T18:05:00Z", updated_at: "2026-11-27T18:05:00Z" }),
      ]);
      act(() => {
        window.dispatchEvent(new Event("online"));
      });
      await waitFor(() => { expect(api.listAttendeesChangedSince).toHaveBeenCalled(); });
      const result = await scanCode(user, "TT-77");
      expect(within(result).getByRole("alert")).toHaveTextContent(`Already in: Bea FollowerWears wristband ${NEW_ID} since`);
    });

    it("scans the codes of a ticket list imported while the screen is open", async () => {
      const api = fakeApi(signed, people(), [], { tickets });
      const user = userEvent.setup();
      render(<ManageApp page={page} api={api} deviceStore={createMemoryManageStore()} />);
      await screen.findByRole("button", { name: /Start camera/ });
      await waitFor(() => { expect(api.listAttendees).toHaveBeenCalled(); });
      // Typed, a 7-character ticket code also reads as a desk code no one has.
      expect(await scanCode(user, "hB6kx2P")).toHaveTextContent("No one on the list has pass HB6-KX2P");
      await user.click(within(screen.getByTestId("scan-result")).getByRole("button", { name: "Close" }));
      // The import in the editor adds a person and their ticket; the next poll brings both.
      api.listAttendeesChangedSince.mockResolvedValueOnce([
        attendee({ id: "a3", name: "Cleo New", ticket_id: null, wristband_id: null, email: null, ref: "C4BG1XY", kind: "ticket", updated_at: "2026-11-27T18:10:00Z" }),
      ]);
      api.listTicketsChangedSince.mockResolvedValueOnce([ticket({ id: "t9", attendee_id: "a3", external_id: "hB6kx2P", updated_at: "2026-11-27T18:10:00Z" })]);
      act(() => {
        window.dispatchEvent(new Event("online"));
      });
      await waitFor(() => { expect(api.listTicketsChangedSince).toHaveBeenCalled(); });
      await user.clear(screen.getByLabelText("Wristband code"));
      await user.type(screen.getByLabelText("Wristband code"), "hB6kx2P");
      await user.click(screen.getByRole("button", { name: "Look up" }));
      expect(await screen.findByTestId("attendee-detail")).toHaveTextContent("Cleo New");
    });

    it("asks before signing out with changes not sent, and takes the list and the queue off the phone", async () => {
      const api = fakeApi(signed, people(), [], { tickets });
      api.assignWristband.mockRejectedValue(new OrganizerApiError("network", 0, "No connection."));
      const store = createMemoryManageStore();
      saveOutbox(store, backendUrl, [{ id: "op-1", kind: "assign", at: "2026-11-27T18:00:00Z", attendeeId: "a2", wristbandId: NEW_ID }]);
      const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
      const user = userEvent.setup();
      render(<ManageApp page={page} api={api} deviceStore={store} />);
      await screen.findByRole("button", { name: /Start camera/ });
      await user.click(screen.getByRole("button", { name: /Sign out/ }));
      expect(confirm).toHaveBeenLastCalledWith("1 changes are not sent yet. Signing out deletes them from this phone. Sign out anyway?");
      expect(api.signOut).not.toHaveBeenCalled();
      await user.click(screen.getByRole("button", { name: /Sign out/ }));
      expect(api.signOut).toHaveBeenCalled();
      expect(loadOutbox(store, backendUrl)).toEqual([]);
      expect(store.read(`sdc-manage-snapshot:${backendUrl}`)).toBeNull();
      confirm.mockRestore();
    });
  });

  it("lets an admin change or clear the email a ticket was given to", async () => {
    const api = fakeApi(signed, people(), [], { tickets });
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Attendees/ }));
    await user.click(await screen.findByRole("button", { name: /Bea Follower/ }));
    await user.click(screen.getByRole("button", { name: "Edit details" }));
    const box = screen.getByLabelText("Ticket given to (email)");
    expect(box).toHaveValue("bea@friend.test");
    await user.clear(box);
    await user.type(box, "Bea.Real@Friend.test");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(api.setAssignedEmail).toHaveBeenCalledWith("a2", "Bea.Real@Friend.test");
    expect(await screen.findByTestId("detail-given-to")).toHaveTextContent("Ticket given to bea.real@friend.test");
    // Saving without touching it does not call it again; an empty box clears it.
    await user.click(screen.getByRole("button", { name: "Edit details" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(api.setAssignedEmail).toHaveBeenCalledTimes(1);
    await user.click(await screen.findByRole("button", { name: "Edit details" }));
    await user.clear(screen.getByLabelText("Ticket given to (email)"));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(api.setAssignedEmail).toHaveBeenLastCalledWith("a2", "");
    await waitFor(() => { expect(screen.queryByTestId("detail-given-to")).not.toBeInTheDocument(); });
  });

  it("lets an admin unlink a person's app account, after asking", async () => {
    const api = fakeApi(signed, people(), [], { tickets });
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Attendees/ }));
    await user.click(await screen.findByRole("button", { name: /Bea Follower/ }));
    expect(screen.queryByRole("button", { name: "Unlink app account" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(await screen.findByRole("button", { name: /Ana Dancer/ }));
    const detail = screen.getByTestId("attendee-detail");
    await user.click(within(detail).getByRole("button", { name: "Unlink app account" }));
    expect(api.unlinkAccount).not.toHaveBeenCalled();
    await user.click(within(detail).getByRole("button", { name: "Unlink app account" }));
    expect(confirm).toHaveBeenLastCalledWith("Unlink Ana Dancer's app account? Their email won't link to this person again by itself.");
    expect(api.unlinkAccount).toHaveBeenCalledWith("a1");
    expect(await within(detail).findByText("No app account")).toBeInTheDocument();
    expect(within(detail).queryByRole("button", { name: "Unlink app account" })).not.toBeInTheDocument();
    confirm.mockRestore();
  });

  it("stops a blocked band at the scanner and names who wore it", async () => {
    const api = fakeApi(signed, people(), [], { blocks: [{ wristband_id: NEW_ID, reason: "lost", attendee_name: "Dani Old", blocked_at: "" }] });
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await screen.findByRole("button", { name: /Start camera/ });
    await user.type(screen.getByLabelText("Wristband code"), NEW_ID);
    await user.click(screen.getByRole("button", { name: "Look up" }));
    const result = await screen.findByTestId("scan-result");
    expect(within(result).getByRole("alert")).toHaveTextContent(`Blocked wristband ${NEW_ID}Reported lost · It was worn by Dani Old.Don't let it in.`);
    expect(within(result).queryByLabelText("Find attendee")).not.toBeInTheDocument();
  });
});

describe("ManageApp: pass kinds and teams (schema 15)", () => {
  const BATTLE_BAND = "BATT0001";
  const ticket = (over: Partial<Ticket>): Ticket => ({
    id: "t1", attendee_id: "a1", source: "tt-door", external_id: "Xk7Pq2R", order_ref: "684", ticket_type: "Mystery Full Pass", holder_name: null,
    holder_email: null, buyer_email: "jonas@x.test", match_email: "jonas@x.test", status: "valid", missing_since: null, email_changed_at: null,
    pass_kind: "Full pass", buyer_name: "Jonas Becker", holder_alias: null, ...over,
  });
  const people = () => [
    attendee({ id: "a1", name: "Jonas Becker", wristband_id: null, ticket_id: null, ref: "K7QX3M9", kind: "ticket", user_id: null, checked_in_at: null, team: "Piroufae", dance_role: "Leader" }),
    attendee({ id: "a2", name: "Lena Vogel", wristband_id: null, ticket_id: null, email: "jonas@x.test", ref: "Z0EKE11", kind: "ticket", user_id: null, checked_in_at: null, team: null, dance_role: "Follower" }),
    attendee({ id: "a3", name: "Katharina Brandt", wristband_id: ID, ticket_id: null, ref: "V1KT0R1", kind: "ticket", user_id: null, checked_in_at: "2026-11-27T18:00:00Z", team: "Spinvokers", dance_role: null }),
  ];
  const tickets = [
    ticket({}),
    ticket({ id: "t2", attendee_id: "a2", external_id: "Lm3Np8W" }),
    ticket({ id: "t3", attendee_id: "a3", external_id: "Tr0R1ka", ticket_type: "Battle Pass", pass_kind: "Battle pass", holder_alias: "Kati", buyer_name: "Katharina Brandt" }),
  ];

  it("shows the pass kind and team, and asks before a band printed for another pass", async () => {
    const api = fakeApi(signed, people(), [], { tickets, codeKinds: { [BATTLE_BAND]: "Battle pass" } });
    const user = userEvent.setup();
    const withTeams = { ...page, sections: [{ id: "s1", type: "schedule", content: { teams: [{ id: "p", name: "Piroufae", color: "#22c55e" }] } }] } as unknown as typeof page;
    render(<ManageApp page={withTeams} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Attendees/ }));
    await user.click(await screen.findByRole("button", { name: /Jonas Becker/ }));
    const pass = screen.getByTestId("detail-pass");
    expect(pass).toHaveTextContent("Full passTeamPiroufaeDance roleLeader");
    // The pass in its own colour, the team in its house colour (the page's schedule teams).
    expect(pass.querySelector("[data-pass]")).toHaveStyle({ background: "#1d4ed8" });
    expect(within(pass).getByText("Piroufae").closest("div")).toHaveStyle({ borderColor: "#22c55e" });
    await user.click(screen.getByRole("button", { name: /Attach a wristband/ }));
    await user.type(screen.getByLabelText("Wristband code"), BATTLE_BAND);
    await user.click(screen.getByRole("button", { name: "Attach" }));
    const warning = await screen.findByTestId("kind-mismatch");
    expect(warning).toHaveTextContent("This wristband is for Battle pass.Jonas Becker has Full pass. Attach it anyway?");
    expect(api.assignWristband).not.toHaveBeenCalled();
    await user.click(within(warning).getByRole("button", { name: "Attach anyway" }));
    expect(api.assignWristband).toHaveBeenCalledWith("a1", BATTLE_BAND, {});
  });

  it("finds people by the attendee's own answer, filters those without a team, and sets a team from the list's teams", async () => {
    const api = fakeApi(signed, people(), [], { tickets });
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Attendees/ }));
    await user.type(await screen.findByLabelText("Search attendees"), "kati");
    expect(screen.getByRole("button", { name: /Katharina Brandt/ })).toHaveTextContent("Battle pass");
    await user.clear(screen.getByLabelText("Search attendees"));
    // Admins filter by house with the Team dropdown (#797); "No team" finds the ones still to place.
    await chooseThemedOption(user, screen.getByRole("combobox", { name: "Team" }), "No team");
    expect(screen.queryByRole("button", { name: /Jonas Becker/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Lena Vogel/ }));
    await user.click(screen.getByRole("button", { name: "Edit details" }));
    const select = screen.getByLabelText("Team");
    await user.click(select);
    expect(within(await screen.findByRole("listbox")).getAllByRole("option").map((o) => o.textContent)).toEqual(["No team", "Piroufae", "Spinvokers"]);
    await user.keyboard("{Escape}");
    await chooseThemedOption(user, select, "Spinvokers");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => { expect(api.updateAttendee).toHaveBeenCalled(); });
    expect(api.updateAttendee.mock.calls[0]?.[1]).toMatchObject({ team: "Spinvokers", dance_role: "Follower" });
  });

  it("gives the door a \"No team yet\" chip (not the admin filters) that toggles back to everyone", async () => {
    const api = fakeApi(signed, people(), [], { tickets, role: "door" });
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Attendees/ }));
    expect(await screen.findByRole("button", { name: /Jonas Becker/ })).toBeInTheDocument();
    // The admin-only dropdowns stay hidden for the door.
    expect(screen.queryByRole("combobox", { name: "Team" })).not.toBeInTheDocument();
    const chip = screen.getByRole("button", { name: "No team yet (1)" });
    expect(chip).toHaveAttribute("aria-pressed", "false");
    await user.click(chip);
    expect(screen.queryByRole("button", { name: /Jonas Becker/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Katharina Brandt/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Lena Vogel/ })).toBeInTheDocument();
    const back = screen.getByRole("button", { name: "Show everyone" });
    expect(back).toHaveAttribute("aria-pressed", "true");
    await user.click(back);
    expect(screen.getByRole("button", { name: /Jonas Becker/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "No team yet (1)" })).toBeInTheDocument();
  });

  it("says at the scanner which pass and team the wearer has", async () => {
    const api = fakeApi(signed, people(), [], { tickets });
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await screen.findByRole("button", { name: /Start camera/ });
    await user.type(screen.getByLabelText("Wristband code"), ID);
    await user.click(screen.getByRole("button", { name: "Look up" }));
    const pass = await screen.findByTestId("scan-pass");
    expect(pass).toHaveTextContent("Battle passTeamSpinvokers");
    expect(pass.querySelector("[data-pass]")).toHaveStyle({ background: "#a21caf" });
  });
});

describe("ManageApp: the pass of someone added by hand", () => {
  const ticket = (over: Partial<Ticket>): Ticket => ({
    id: "t1", attendee_id: "a1", source: "tt-door", external_id: "Xk7Pq2R", order_ref: null, ticket_type: "Battle Pass", holder_name: null,
    holder_email: null, buyer_email: null, match_email: null, status: "valid", missing_since: null, email_changed_at: null,
    pass_kind: "Battle pass", buyer_name: null, holder_alias: null, ...over,
  });
  const people = () => [attendee({ id: "a1", name: "Jonas Becker", wristband_id: null, ticket_id: null, ref: "K7QX3M9", kind: "ticket" })];

  const addDani = async (api: ReturnType<typeof fakeApi>, pass?: string) => {
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Attendees/ }));
    await user.click(await screen.findByRole("button", { name: /^Add/ }));
    await user.type(screen.getByLabelText("Name"), "Dani");
    if (pass) await chooseThemedOption(user, screen.getByLabelText("Pass"), pass);
    await user.click(screen.getByRole("button", { name: "Add" }));
    return user;
  };

  it("offers Battle, Full and the full-pass roles, spelled as the list spells them, and saves the choice as a manual ticket", async () => {
    const api = fakeApi(signed, people(), [], { tickets: [ticket({ pass_kind: "Full pass" }), ticket({ id: "t2", pass_kind: "Party pass" }), ticket({ id: "t3", pass_kind: "Battle Pass" })] });
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Attendees/ }));
    await user.click(await screen.findByRole("button", { name: /^Add/ }));
    await user.click(screen.getByLabelText("Pass"));
    expect(within(await screen.findByRole("listbox")).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "No pass", "Battle Pass", "Full pass", "Full pass Artist", "Full pass Quest Dancer", "Full pass Staff",
    ]);
    await user.keyboard("{Escape}");
    await user.type(screen.getByLabelText("Name"), "Dani");
    await chooseThemedOption(user, screen.getByLabelText("Pass"), "Battle Pass");
    await user.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => { expect(api.addManualTicket).toHaveBeenCalledWith("new", { externalId: expect.any(String) as string, passKind: "Battle Pass", ticketType: "Battle Pass", holderName: "Dani" }); });
    // The new person shows with their pass at once, without waiting for the next poll.
    expect(await screen.findByRole("button", { name: /Dani/ })).toHaveTextContent("Battle Pass");
  });

  it("generates an ARTIST-/QUESTDANCER- ticket id for a role pass and marks the ticket type (no ticket id field)", async () => {
    const api = fakeApi(signed, people(), [], { tickets: [ticket({ pass_kind: "Full pass" })] });
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Attendees/ }));
    await user.click(await screen.findByRole("button", { name: /^Add/ }));
    await user.type(screen.getByLabelText("Name"), "Dani");
    await chooseThemedOption(user, screen.getByLabelText("Pass"), "Full pass Quest Dancer");
    // A role pass generates its own id: no ticket-id field to type into.
    expect(screen.queryByLabelText(/Ticket id/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => {
      expect(api.addManualTicket).toHaveBeenCalledWith("new", { externalId: expect.stringMatching(/^QUESTDANCER-/) as string, passKind: "Full pass", ticketType: "Quest Dancer", holderName: "Dani" });
    });
  });

  it("uses the typed ticket id, and adds no ticket when no pass is chosen", async () => {
    const api = fakeApi(signed, people(), [], { tickets: [ticket({})] });
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Attendees/ }));
    await user.click(await screen.findByRole("button", { name: /^Add/ }));
    await user.type(screen.getByLabelText("Name"), "Dani");
    await user.type(screen.getByLabelText("Ticket id (optional)"), "DOOR-7");
    await chooseThemedOption(user, screen.getByLabelText("Pass"), "Full pass");
    await user.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => { expect(api.addManualTicket).toHaveBeenCalledWith("new", { externalId: "DOOR-7", passKind: "Full pass", ticketType: "Full pass", holderName: "Dani" }); });
    api.addManualTicket.mockClear();
    await user.click(await screen.findByRole("button", { name: /^Add/ }));
    await user.type(screen.getByLabelText("Name"), "Eli");
    await user.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => { expect(api.createAttendee).toHaveBeenCalledTimes(2); });
    expect(api.addManualTicket).not.toHaveBeenCalled();
  });

  it("takes the person out again when their pass cannot be saved, so Add can be retried", async () => {
    const api = fakeApi(signed, people(), [], { tickets: [ticket({})] });
    api.addManualTicket.mockRejectedValueOnce(new OrganizerApiError("network", 0, "No connection."));
    await addDani(api, "Battle pass");
    expect(await screen.findByRole("alert")).toHaveTextContent("No connection.");
    expect(api.deleteAttendee).toHaveBeenCalledWith("new");
    expect(screen.getByLabelText("Name")).toHaveValue("Dani");
  });

  it("has no pass field on a project before schema 15", async () => {
    const api = fakeApi(signed, people(), [], { tickets: [ticket({ pass_kind: undefined })] });
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Attendees/ }));
    await user.click(await screen.findByRole("button", { name: /^Add/ }));
    expect(screen.queryByLabelText("Pass")).not.toBeInTheDocument();
  });
});

describe("ManageApp: Artists, Quest Dancers and a friend's ticket at the door (schema 23)", () => {
  const ticket = (over: Partial<Ticket>): Ticket => ({
    id: "t1", attendee_id: "a1", source: "tt-door", external_id: "Xk7Pq2R", order_ref: "684", ticket_type: "Full Pass", holder_name: null,
    holder_email: null, buyer_email: "mara@x.test", match_email: "mara@x.test", status: "valid", missing_since: null, email_changed_at: null,
    pass_kind: "Full pass", buyer_name: "Mara Lind", holder_alias: null, ...over,
  });
  const people = () => [
    attendee({ id: "a1", name: "Mara Lind", wristband_id: null, ticket_id: null, ref: "K7QX3M9", kind: "ticket", user_id: null, checked_in_at: null, assigned_email: null }),
    attendee({ id: "a2", name: "Noah Pike", wristband_id: null, ticket_id: null, email: null, ref: "Z0EKE11", kind: "ticket", user_id: null, checked_in_at: null, assigned_email: null }),
    attendee({ id: "a3", name: "Olga Sand", wristband_id: null, ticket_id: null, email: "olga@x.test", ref: "V1KT0R1", kind: "ticket", user_id: null, checked_in_at: null, assigned_email: null }),
    attendee({ id: "a4", name: "Piet Rowe", wristband_id: null, ticket_id: null, email: null, ref: "B3AF0WX", kind: "ticket", user_id: "u4", checked_in_at: null, assigned_email: null }),
  ];
  // Mara bought her Artist pass, Noah's Quest Dancer pass and Piet's (Piet already in the app); Olga bought her own.
  const tickets = [
    ticket({ ticket_type: "Artist", pass_kind: "Artist" }),
    ticket({ id: "t2", attendee_id: "a2", external_id: "Lm3Np8W", ticket_type: "QUEST DANCER" }),
    ticket({ id: "t3", attendee_id: "a3", external_id: "Tr0R1ka", buyer_email: "olga@x.test", match_email: "olga@x.test", buyer_name: "Olga Sand" }),
    ticket({ id: "t4", attendee_id: "a4", external_id: "Qw4Er5T" }),
  ];
  const open = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await user.click(await screen.findByRole("button", { name: /Attendees/ }));
    await user.click(await screen.findByRole("button", { name: (accessible) => accessible.includes(name) }));
  };

  it("shows an Artist or Quest Dancer ticket as their full pass, and takes a full-pass band without asking", async () => {
    const api = fakeApi(signed, people(), [], { tickets, codeKinds: { [NEW_ID]: "Full pass" } });
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await open(user, "Mara Lind");
    const pass = screen.getByTestId("detail-pass").querySelector("[data-pass]");
    expect(pass).toHaveTextContent("Artist · Full pass");
    expect(pass).toHaveStyle({ background: "#1d4ed8" });
    await user.click(screen.getByRole("button", { name: /Attach a wristband/ }));
    await user.type(screen.getByLabelText("Wristband code"), NEW_ID);
    await user.click(screen.getByRole("button", { name: "Attach" }));
    await waitFor(() => { expect(api.assignWristband).toHaveBeenCalledWith("a1", NEW_ID, {}); });
    expect(screen.queryByTestId("kind-mismatch")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(await screen.findByRole("button", { name: /Noah Pike/ }));
    expect(screen.getByTestId("detail-pass").querySelector("[data-pass]")).toHaveTextContent("QUEST DANCER · Full pass");
  });

  it("lets the door give a ticket bought with an email that bought others to a friend's email, while they have no account", async () => {
    const api = fakeApi(signed, people(), [], { tickets, role: "door" });
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await open(user, "Noah Pike");
    await user.click(screen.getByRole("button", { name: "Add their email" }));
    const box = screen.getByLabelText("A friend bought this ticket? Type the email they will sign in to the app with.");
    await user.type(box, "Noah@Friend.test");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(api.setAssignedEmail).toHaveBeenCalledWith("a2", "Noah@Friend.test");
    expect(await screen.findByTestId("detail-given-to")).toHaveTextContent("Ticket given to noah@friend.test");
    expect(screen.getByRole("button", { name: "Change their email" })).toBeInTheDocument();
    // Olga's email bought only her own ticket; Piet is already in the app.
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(await screen.findByRole("button", { name: /Olga Sand/ }));
    expect(screen.queryByTestId("give-ticket")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(await screen.findByRole("button", { name: /Piet Rowe/ }));
    expect(screen.queryByTestId("give-ticket")).not.toBeInTheDocument();
  });

  it("says why when the project refuses the door", async () => {
    const api = fakeApi(signed, people(), [], { tickets, role: "door" });
    api.setAssignedEmail.mockRejectedValueOnce(new OrganizerApiError("forbidden", 403, "This email is not an organizer of this app.", "42501", "ticket_not_shared"));
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await open(user, "Noah Pike");
    await user.click(screen.getByRole("button", { name: "Add their email" }));
    await user.type(screen.getByRole("textbox", { name: /A friend bought this ticket/ }), "noah@friend.test");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await within(screen.getByTestId("give-ticket-form")).findByRole("alert")).toHaveTextContent("No other ticket was bought with this ticket's email, so it stays theirs. Ask an admin.");
  });

  it("offers an artist or quest dancer the public-profile link box fields and saves them; a participant has none", async () => {
    const api = fakeApi(signed, people().map((p) => ({ ...p, website: null, link_image_url: null })), [], { tickets });
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    // Mara holds an Artist ticket: the Website and Link image fields are offered as an override.
    await open(user, "Mara Lind");
    await user.click(screen.getByRole("button", { name: "Edit details" }));
    await user.type(screen.getByLabelText("Website (override)"), "https://mara.example");
    await user.type(screen.getByLabelText("Link image (override)"), "https://img.example/mara.png");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => { expect(api.updateAttendee).toHaveBeenCalled(); });
    expect(api.updateAttendee.mock.calls[0]?.[1]).toMatchObject({ website: "https://mara.example", link_image_url: "https://img.example/mara.png" });
    // Noah holds a Quest Dancer ticket: the same override fields are offered (he is not a scheduled artist).
    await user.click(await screen.findByRole("button", { name: "Back" }));
    await user.click(await screen.findByRole("button", { name: /Noah Pike/ }));
    await user.click(screen.getByRole("button", { name: "Edit details" }));
    expect(screen.getByLabelText("Website (override)")).toBeInTheDocument();
    expect(screen.getByLabelText("Link image (override)")).toBeInTheDocument();
    // Olga holds a plain participant ticket: no link fields.
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(await screen.findByRole("button", { name: "Back" }));
    await user.click(await screen.findByRole("button", { name: /Olga Sand/ }));
    await user.click(screen.getByRole("button", { name: "Edit details" }));
    expect(screen.queryByLabelText("Website (override)")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Link image (override)")).not.toBeInTheDocument();
  });

  it("lets an admin preview a profile full-screen (Back, not Open app), with the poster photo and link box", async () => {
    const schedulePage = {
      ...page,
      sections: [{ id: "s1", type: "schedule", content: { artists: [{ name: "Mara Lind", photo: "https://m/mara-poster.jpg" }], teams: [{ id: "p", name: "Piroufae", color: "#22c55e" }] } }],
    } as unknown as typeof page;
    const artist = attendee({ id: "a1", name: "Mara Lind", ref: "K7QX3M9", kind: "ticket", profile_public: true, website: "https://mara.example", link_image_url: "https://img.example/mara.png", team: "Piroufae" });
    const api = fakeApi(signed, [artist], [], { tickets: [tickets[0] as Ticket] });
    const user = userEvent.setup();
    render(<ManageApp page={schedulePage} api={api} />);
    await open(user, "Mara Lind");
    await user.click(screen.getByTestId("preview-profile"));
    const card = await screen.findByTestId("profile-card");
    expect(within(card).getByText("Mara")).toBeInTheDocument(); // first name only
    expect(within(card).queryByText("Mara Lind")).not.toBeInTheDocument();
    // The portrait photo is the same one the schedule and poster use (no photo_url of its own).
    // (The portrait is decorative — alt="" — so query it by src rather than the img role.)
    expect(card.querySelector('img[src="https://m/mara-poster.jpg"]')).not.toBeNull();
    // The link box opens the artist's website.
    expect(within(card).getByTestId("profile-link-box")).toHaveAttribute("href", "https://mara.example");
    // A Back button (not the page's "Open app") closes the preview back to the person.
    await user.click(within(card).getByTestId("profile-preview-back"));
    await waitFor(() => { expect(screen.queryByTestId("profile-card")).not.toBeInTheDocument(); });
    expect(screen.getByTestId("attendee-detail")).toBeInTheDocument();
  });

  it("lets the door add an email to a no-email Quest Dancer so they can link the app", async () => {
    const qd = attendee({ id: "a9", name: "Quinn Vale", wristband_id: null, ticket_id: null, email: null, ref: "QV00001", kind: "manual", user_id: null, checked_in_at: null, assigned_email: null });
    const qdTicket = ticket({ id: "t9", attendee_id: "a9", external_id: "QUESTDANCER077", ticket_type: "Quest Dancer", pass_kind: "Full pass", holder_name: null, buyer_email: null, match_email: null, buyer_name: null });
    const api = fakeApi(signed, [qd], [], { tickets: [qdTicket], role: "door" });
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await open(user, "Quinn Vale");
    // Not a friend-ticket case: it's the add-email action instead.
    expect(screen.queryByTestId("give-ticket")).not.toBeInTheDocument();
    await user.click(screen.getByTestId("add-email"));
    await user.type(screen.getByRole("textbox", { name: /No email on file/ }), "Quinn.Vale@crew.test");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(api.setAssignedEmail).toHaveBeenCalledWith("a9", "Quinn.Vale@crew.test");
    expect(await screen.findByTestId("detail-given-to")).toHaveTextContent("Ticket given to quinn.vale@crew.test");
    expect(screen.getByRole("button", { name: "Change email" })).toBeInTheDocument();
  });
});

describe("ManageApp: personal points (schema 16)", () => {
  const people = () => [
    attendee({ id: "a1", name: "Ana Dancer", wristband_id: ID, ref: "K7QX3M9", kind: "ticket", user_id: null, checked_in_at: "2026-11-27T18:00:00Z", team: "Piroufae" }),
  ];

  it("awards points on the person, with a reason, and undoes the last one", async () => {
    const api = fakeApi(signed, people(), [], { awards: [{ id: 1, attendee_id: "a1", points: 5, reason: "Warm-up", created_at: "" }] });
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Attendees/ }));
    await user.click(await screen.findByRole("button", { name: /Ana Dancer/ }));
    const control = await screen.findByTestId("points-control");
    expect(within(control).getByTestId("points-total")).toHaveTextContent("5");
    await user.type(within(control).getByLabelText("Reason (optional)"), "Battle round 1");
    await user.click(within(control).getByRole("button", { name: "Add 10 points" }));
    await waitFor(() => { expect(api.awardPoints).toHaveBeenCalledWith("a1", 10, "Battle round 1", expect.any(String)); });
    await waitFor(() => { expect(within(control).getByTestId("points-total")).toHaveTextContent("15"); });
    const recent = await within(control).findByRole("list", { name: "Latest points" });
    expect(recent).toHaveTextContent("+10Battle round 1");
    await user.click(within(recent).getAllByRole("button", { name: "Undo" })[0] as HTMLElement);
    await waitFor(() => { expect(api.deletePointsAward).toHaveBeenCalledWith(2); });
    await waitFor(() => { expect(within(control).getByTestId("points-total")).toHaveTextContent("5"); });
  });

  it("awards points straight from a wristband scan", async () => {
    const api = fakeApi(signed, people());
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await screen.findByRole("button", { name: /Start camera/ });
    await user.type(screen.getByLabelText("Wristband code"), ID);
    await user.click(screen.getByRole("button", { name: "Look up" }));
    const result = await screen.findByTestId("scan-result");
    await user.click(within(result).getByRole("button", { name: "Add 5 points" }));
    await waitFor(() => { expect(api.awardPoints).toHaveBeenCalledWith("a1", 5, undefined, expect.any(String)); });
    expect(within(result).queryByLabelText("Reason (optional)")).not.toBeInTheDocument();
  });
});

describe("ManageApp: admins and door staff (schema 16, door since 21)", () => {
  const people = () => [
    attendee({ id: "a1", name: "Ana Dancer", wristband_id: ID, ref: "K7QX3M9", kind: "ticket", user_id: null, checked_in_at: "2026-11-27T18:00:00Z", team: "Piroufae" }),
    attendee({ id: "a2", name: "Bea Follower", wristband_id: null, ticket_id: null, email: null, ref: "B3AF0WX", kind: "ticket", user_id: null, checked_in_at: null, team: null }),
  ];

  it("gives door the entrance only: scan, look up, attach — no adding, editing, points or team", async () => {
    const api = fakeApi(signed, people(), [], { role: "door" });
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await screen.findByRole("button", { name: /Start camera/ });
    expect(screen.queryByRole("button", { name: /Team/ })).not.toBeInTheDocument();
    // A scan of a worn band: who it is, no points.
    await user.type(screen.getByLabelText("Wristband code"), ID);
    await user.click(screen.getByRole("button", { name: "Look up" }));
    const result = await screen.findByTestId("scan-result");
    expect(result).toHaveTextContent("Ana Dancer");
    expect(within(result).queryByTestId("points-control")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close" }));
    // A new band: attach to someone on the list, but no new attendee.
    await user.type(screen.getByLabelText("Wristband code"), NEW_ID);
    await user.click(screen.getByRole("button", { name: "Look up" }));
    expect(await screen.findByText(`New wristband ${NEW_ID}`)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /New attendee/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Bea Follower/ }));
    await waitFor(() => { expect(api.assignWristband).toHaveBeenCalledWith("a2", NEW_ID, {}); });
    // The list: no Add; the person: attach or replace, but no edit and no points.
    await user.click(screen.getByRole("button", { name: /Attendees/ }));
    expect(screen.queryByRole("button", { name: /^Add$/ })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: /Ana Dancer/ }));
    expect(screen.getByRole("button", { name: /Replace the wristband/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit details" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Unlink app account" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("points-control")).not.toBeInTheDocument();
    expect(api.listPointsAwards).not.toHaveBeenCalled();
  });

  it("lets an admin add door staff, change a role and remove someone, and keeps an admin", async () => {
    const api = fakeApi(signed, people());
    const user = userEvent.setup();
    render(<ManageApp page={page} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Team/ }));
    const panel = await screen.findByTestId("team-panel");
    expect(await within(panel).findByText("org@fest.test")).toBeInTheDocument();
    expect(panel).toHaveTextContent("(you)");
    await user.type(within(panel).getByLabelText("Email"), "Door@Fest.test");
    await user.click(within(panel).getByRole("button", { name: /Add to the team/ }));
    expect(api.setTeamMember).toHaveBeenCalledWith("Door@Fest.test", "door");
    expect(await within(panel).findByText("door@fest.test")).toBeInTheDocument();
    // The last admin cannot step down.
    await chooseThemedOption(user, within(panel).getByLabelText("Role of org@fest.test"), "Score");
    expect(await within(panel).findByRole("alert")).toHaveTextContent("The team needs at least one admin.");
    await user.click(within(panel).getByRole("button", { name: "Remove door@fest.test" }));
    expect(api.removeTeamMember).toHaveBeenCalledWith("door@fest.test");
    await waitFor(() => { expect(within(panel).queryByText("door@fest.test")).not.toBeInTheDocument(); });
  });

  it("gives an admin a Stats overview of the roster, and hides it from door staff", async () => {
    const statsPeople = () => [
      attendee({ id: "a1", name: "Ana Artist", wristband_id: null, ticket_id: null, ref: "AAA0001", kind: "ticket", user_id: "u1", checked_in_at: "2026-11-27T18:00:00Z", dance_role: "Leader", team: "Eledancers", profile_public: true }),
      attendee({ id: "a2", name: "Bea Follower", wristband_id: null, ticket_id: null, email: null, ref: "BBB0002", kind: "ticket", user_id: null, checked_in_at: null, dance_role: "Follower", team: "Spinvokers", profile_public: false }),
    ];
    const statsTickets: Ticket[] = [
      { id: "t1", attendee_id: "a1", source: "manual", external_id: "ARTIST1", order_ref: null, ticket_type: "Artist", holder_name: null, holder_email: null, buyer_email: null, match_email: null, status: "valid", missing_since: null, email_changed_at: null, pass_kind: "Full pass", buyer_name: null, holder_alias: null },
      { id: "t2", attendee_id: "a2", source: "tickettailor", external_id: "TT-2", order_ref: null, ticket_type: "Full Pass", holder_name: null, holder_email: null, buyer_email: null, match_email: null, status: "valid", missing_since: null, email_changed_at: null, pass_kind: "Full pass", buyer_name: null, holder_alias: null },
    ];
    const api = fakeApi(signed, statsPeople(), [], { tickets: statsTickets });
    const user = userEvent.setup();
    const admin = render(<ManageApp page={page} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Stats/ }));
    const stats = await screen.findByTestId("stats-panel");
    expect(stats).toHaveTextContent("Artists1");
    expect(stats).toHaveTextContent("Participants1");
    expect(stats).toHaveTextContent("Full pass2");
    expect(stats).toHaveTextContent("Eledancers1");
    expect(stats).toHaveTextContent("Spinvokers1");
    expect(stats).toHaveTextContent("Leaders1");
    expect(stats).toHaveTextContent("Followers1");
    expect(stats).toHaveTextContent("App account linked1");
    expect(stats).toHaveTextContent("Checked in1");
    expect(stats).toHaveTextContent("Public profile1");
    // Bea has no email of her own (not linked, no holder email); Ana is linked.
    expect(stats).toHaveTextContent("No email1");
    // Filter the house split to Artists only: Ana (Eledancers) stays, Bea (Spinvokers, participant) drops.
    await chooseThemedOption(user, within(stats).getByRole("combobox", { name: "Filter houses by pass" }), "Artists");
    expect(within(stats).getByText("Eledancers")).toBeInTheDocument();
    expect(within(stats).queryByText("Spinvokers")).not.toBeInTheDocument();
    admin.unmount();

    const doorApi = fakeApi(signed, statsPeople(), [], { tickets: statsTickets, role: "door" });
    render(<ManageApp page={page} api={doorApi} />);
    await screen.findByRole("button", { name: /Start camera/ });
    expect(screen.queryByRole("button", { name: /Stats/ })).not.toBeInTheDocument();
  });
});

describe("ManageApp: door, score and the points scanner (schemas 21-22)", () => {
  const people = () => [
    attendee({ id: "a1", name: "Ana Dancer", wristband_id: ID, ref: "K7QX3M9", kind: "ticket", user_id: null, checked_in_at: null, team: null }),
    attendee({ id: "a2", name: "Bea Follower", wristband_id: NEW_ID, ref: "B3AF0WX", kind: "ticket", user_id: null, checked_in_at: null, team: null }),
  ];
  // Friday 27 November 2026, 10:05 UTC: Room A and Room B classes started 5 minutes ago.
  const NOW = "2026-11-27T10:05:00Z";
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(NOW));
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const today = "2026-11-27";
  const schedulePage = {
    ...page,
    app_timezone: "UTC",
    sections: [
      {
        id: "sched",
        type: "schedule",
        show: true,
        sort_order: 0,
        content: {
          days: [{ id: "d1", label: "Friday", date: today }],
          rooms: [{ id: "r1", name: "Room A" }, { id: "r2", name: "Room B" }, { id: "r3", name: "Room C" }],
          sessions: [
            { id: "s1", dayId: "d1", roomId: "r1", title: "Bachata 1", start: "10:00", end: "11:00" },
            { id: "s2", dayId: "d1", roomId: "r2", title: "Salsa 1", start: "10:00", end: "11:00" },
            { id: "s3", dayId: "d1", roomId: "r1", title: "Bachata 2", start: "14:00", end: "15:00" },
            { id: "s4", dayId: "d1", roomId: "r3", title: "Zouk 1", start: "12:00", end: "13:00" },
          ],
        },
      },
    ],
  } as unknown as Parameters<typeof ManageApp>[0]["page"];
  const typeCode = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
    await user.type(screen.getByLabelText("Or type the wristband or desk code"), code);
    await user.click(screen.getByRole("button", { name: "Look up" }));
  };

  it("gives score the points scanner only: a room scans for its class open now, and the project decides", async () => {
    const api = fakeApi(signed, people(), [], { role: "score" });
    const user = userEvent.setup();
    render(<ManageApp page={schedulePage} api={api} />);
    expect(await screen.findByText("Where are you scoring?")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Attendees/ })).not.toBeInTheDocument();
    expect(screen.queryByTestId("view-as")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Special event/ })).not.toBeInTheDocument();
    expect(screen.queryByTestId("score-settings")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Room A/ })).toHaveTextContent("Now: Bachata 1");
    expect(screen.getByRole("button", { name: /Room C/ })).toHaveTextContent("Next: Zouk 1 · from Friday · 11:40");
    // No class to pick: the room's class open now.
    await user.click(screen.getByRole("button", { name: /Room A/ }));
    const scanner = await screen.findByTestId("score-scanner");
    expect(scanner).toHaveTextContent("Bachata 1");
    await waitFor(() => { expect(scanner).toHaveTextContent("+15 points per person · points from 09:40 to 10:20"); });
    await typeCode(user, ID);
    expect(await screen.findByTestId("score-result")).toHaveTextContent("+15 for Ana Dancer");
    expect(api.scoreClass).toHaveBeenCalledWith(
      ID,
      expect.objectContaining({ sessionRef: "sched/s1", room: "Room A", title: "Bachata 1", start: `${today}T10:00:00.000Z` }),
      expect.any(String),
      NOW.replace("Z", ".000Z"),
    );
    // Her pass's desk code, typed: the same person, already scored in this class.
    await typeCode(user, "k7q-x3m9");
    await waitFor(() => { expect(screen.getByTestId("score-result")).toHaveTextContent("Ana Dancer already scored here"); });
    await typeCode(user, "hello");
    expect(screen.getByTestId("score-result")).toHaveTextContent("That is not a wristband or a pass.");
    expect(api.scoreClass).toHaveBeenCalledTimes(2);
    // Change goes back to the rooms.
    await user.click(screen.getByRole("button", { name: "Change" }));
    expect(await screen.findByText("Where are you scoring?")).toBeInTheDocument();
    expect(api.listAttendees).not.toHaveBeenCalled();
  });

  it("gives door + score the entrance and the points scanner, without admin tabs, special events or settings (schema 29)", async () => {
    const api = fakeApi(signed, people(), [], { role: "door_score" });
    const user = userEvent.setup();
    render(<ManageApp page={schedulePage} api={api} />);
    // The door's screens first: the entrance scanner and the list.
    expect(await screen.findByRole("button", { name: /Start camera/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Attendees/ })).toBeInTheDocument();
    expect(screen.queryByTestId("view-as")).not.toBeInTheDocument();
    for (const adminTab of [/Team/, /Stats/, /Announce/]) expect(screen.queryByRole("button", { name: adminTab })).not.toBeInTheDocument();
    // Points: the score scanner, as Score sees it.
    await user.click(screen.getByRole("button", { name: /^Points$/ }));
    expect(await screen.findByText("Where are you scoring?")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Special event/ })).not.toBeInTheDocument();
    expect(screen.queryByTestId("score-settings")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Room A/ }));
    await screen.findByTestId("score-scanner");
    await typeCode(user, ID);
    expect(await screen.findByTestId("score-result")).toHaveTextContent("+15 for Ana Dancer");
    expect(api.listPointsAwards).not.toHaveBeenCalled();
  });

  it("says a room has no points to award outside its classes' scanning time, and hides the scanner", async () => {
    const api = fakeApi(signed, people(), [], { role: "score" });
    const user = userEvent.setup();
    render(<ManageApp page={schedulePage} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Room C/ }));
    const closed = await screen.findByTestId("score-room-closed");
    expect(closed).toHaveTextContent("No points to award in this room right now.");
    expect(closed).toHaveTextContent("Next: Zouk 1 · from Friday · 11:40");
    expect(screen.queryByLabelText("Or type the wristband or desk code")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Start camera/ })).not.toBeInTheDocument();
  });

  it("shows the project's answer for a scan that reached it after the class's scanning time", async () => {
    const api = fakeApi(signed, people(), [], { role: "score" });
    api.scoreClass.mockResolvedValueOnce({ status: "closed", name: "Ana Dancer", points: 0, total: 0 });
    const user = userEvent.setup();
    render(<ManageApp page={schedulePage} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Room A/ }));
    await typeCode(user, ID);
    expect(await screen.findByTestId("score-result")).toHaveTextContent("Ana Dancer: outside this class's scanning time");
  });

  it("sends scans without waiting for the previous answer, for a fast line of people", async () => {
    const api = fakeApi(signed, [...people(), attendee({ id: "a3", name: "Cleo Third", wristband_id: "ABCDEFGN", ref: "C3EF0WX" })], [], { role: "score" });
    // The first answer is slow: the next scans go out anyway.
    let answerFirst: (a: ScoreAnswer) => void = () => undefined;
    api.scoreClass.mockImplementationOnce(() => new Promise((resolve) => { answerFirst = resolve; }));
    const user = userEvent.setup();
    render(<ManageApp page={schedulePage} api={api} />);
    await user.click(await screen.findByRole("button", { name: /Room A/ }));
    await typeCode(user, ID);
    await typeCode(user, NEW_ID);
    await typeCode(user, "ABCDEFGN");
    await waitFor(() => { expect(api.scoreClass).toHaveBeenCalledTimes(3); });
    expect(await screen.findByTestId("score-result")).toHaveTextContent("+15 for Cleo Third");
    act(() => {
      answerFirst({ status: "scored", name: "Ana Dancer", points: 15, total: 15 });
    });
    expect(await screen.findByText("+15 for Ana Dancer")).toBeInTheDocument();
  });

  it("keeps a scan on the phone while the project does not answer, and sends it when back", async () => {
    const api = fakeApi(signed, people(), [], { role: "score" });
    api.scoreClass.mockRejectedValueOnce(new OrganizerApiError("network", 0, "offline"));
    const store = createMemoryManageStore();
    const user = userEvent.setup();
    render(<ManageApp page={schedulePage} api={api} deviceStore={store} />);
    await user.click(await screen.findByRole("button", { name: /Room B/ }));
    await typeCode(user, NEW_ID);
    expect(await screen.findByText("Not sent yet, trying again. Changes waiting: 1")).toBeInTheDocument();
    expect(screen.getByTestId("score-result")).toHaveTextContent("Kept on this phone, sending…");
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    await waitFor(() => { expect(screen.getByTestId("score-result")).toHaveTextContent("+15 for Bea Follower"); });
    // The retry is the same scan: one id, counted once, at the time it was scanned.
    const calls = api.scoreClass.mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0]?.[2]).toBe(calls[1]?.[2]);
    expect(calls[1]?.[3]).toBe(calls[0]?.[3]);
  });

  it("lets an admin view as door or score, and keeps the choice", async () => {
    const api = fakeApi(signed, people());
    const store = createMemoryManageStore();
    const user = userEvent.setup();
    const { unmount } = render(<ManageApp page={schedulePage} api={api} deviceStore={store} />);
    const viewAs = await screen.findByTestId("view-as");
    expect(await screen.findByRole("button", { name: /Team/ })).toBeInTheDocument();
    await user.click(within(viewAs).getByRole("button", { name: "Score" }));
    expect(await screen.findByText("Where are you scoring?")).toBeInTheDocument();
    expect(viewAs).toHaveTextContent("You see what a Score team member sees.");
    expect(screen.queryByRole("button", { name: /Special event/ })).not.toBeInTheDocument();
    expect(screen.queryByTestId("score-settings")).not.toBeInTheDocument();
    await user.click(within(viewAs).getByRole("button", { name: "Door" }));
    expect(await screen.findByRole("button", { name: /Start camera/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Team/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Points$/ })).not.toBeInTheDocument();
    await user.click(within(viewAs).getByRole("button", { name: "Door + Score" }));
    expect(await screen.findByRole("button", { name: /^Points$/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Team/ })).not.toBeInTheDocument();
    await user.click(within(viewAs).getByRole("button", { name: "Door" }));
    unmount();
    render(<ManageApp page={schedulePage} api={api} deviceStore={store} />);
    const again = await screen.findByTestId("view-as");
    expect(within(again).getByRole("button", { name: "Door" })).toHaveAttribute("aria-pressed", "true");
    await user.click(within(again).getByRole("button", { name: "Admin" }));
    expect(await screen.findByRole("button", { name: /Team/ })).toBeInTheDocument();
  });

  it("scopes special events to the viewed role: an admin viewing as Score sees only score-allowed ones (schema 33)", async () => {
    const api = fakeApi(signed, people(), [], {
      events: [
        { id: "e1", name: "Admin Battle", points: 50, repeatable: false, scoreAllowed: false },
        { id: "e2", name: "Open Battle", points: 7, repeatable: false, scoreAllowed: true },
      ],
    });
    const user = userEvent.setup();
    render(<ManageApp page={schedulePage} api={api} />);
    const viewAs = await screen.findByTestId("view-as");
    // As admin, the event picker lists every event.
    await user.click(await screen.findByRole("button", { name: /^Points$/ }));
    await user.click(await screen.findByRole("button", { name: /Special event/ }));
    expect(await screen.findByRole("button", { name: /Admin Battle/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Open Battle/ })).toBeInTheDocument();
    // View as Score (same admin session, so score_setup still returns both): only the
    // score-allowed event is offered.
    await user.click(within(viewAs).getByRole("button", { name: "Score" }));
    await user.click(await screen.findByRole("button", { name: /Special event/ }));
    expect(await screen.findByRole("button", { name: /Open Battle/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Admin Battle/ })).not.toBeInTheDocument();
  });

  it("lets an admin set the points per class, add a special event and score it once per person", async () => {
    const api = fakeApi(signed, people());
    const user = userEvent.setup();
    render(<ManageApp page={schedulePage} api={api} />);
    await user.click(await screen.findByRole("button", { name: /^Points$/ }));
    const settings = await screen.findByTestId("score-settings");
    const perClass = within(settings).getByLabelText("Points per class");
    await waitFor(() => { expect(perClass).toHaveValue(15); });
    await user.clear(perClass);
    await user.type(perClass, "20");
    await user.click(within(settings).getByRole("button", { name: "Save" }));
    expect(api.setClassPoints).toHaveBeenCalledWith(20);
    await user.type(within(settings).getByLabelText("Event name"), "Friday battle");
    await user.type(within(settings).getByLabelText("Points"), "50");
    await user.click(within(settings).getByRole("button", { name: /Add event/ }));
    expect(api.savePointsEvent).toHaveBeenCalledWith({ name: "Friday battle", points: 50, repeatable: false, scoreAllowed: false });
    expect(await within(settings).findByText("Friday battle")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Special event/ }));
    await user.click(await screen.findByRole("button", { name: /Friday battle/ }));
    expect(await screen.findByTestId("score-scanner")).toHaveTextContent("+50 points per person");
    await typeCode(user, ID);
    expect(await screen.findByTestId("score-result")).toHaveTextContent("+50 for Ana Dancer");
    await typeCode(user, ID);
    await waitFor(() => { expect(screen.getByTestId("score-result")).toHaveTextContent("Ana Dancer already scored here"); });
    expect(api.scoreEvent).toHaveBeenCalledWith(ID, "e1", expect.any(String));
  });

  it("lets the score team scan a score-allowed special event, but not the settings (schema 32)", async () => {
    const api = fakeApi(signed, people(), [], { role: "score", events: [{ id: "e1", name: "Open Battle", points: 7, repeatable: false, scoreAllowed: true }] });
    const user = userEvent.setup();
    render(<ManageApp page={schedulePage} api={api} />);
    expect(await screen.findByText("Where are you scoring?")).toBeInTheDocument();
    // No admin-only settings, but the special-event button is there now there is one to give.
    // The score team sees it only once the events have loaded, which is after the heading shows.
    expect(screen.queryByTestId("score-settings")).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: /Special event/ }));
    await user.click(await screen.findByRole("button", { name: /Open Battle/ }));
    expect(await screen.findByTestId("score-scanner")).toHaveTextContent("+7 points per person");
    await typeCode(user, ID);
    expect(await screen.findByTestId("score-result")).toHaveTextContent("+7 for Ana Dancer");
    expect(api.scoreEvent).toHaveBeenCalledWith(ID, "e1", expect.any(String));
  });

  it("says when the festival project needs its newest setup", async () => {
    const api = fakeApi(signed, people(), [], { role: "score" });
    api.scoreSetup.mockRejectedValue(new OrganizerApiError("invalid", 404, "needs setup", "PGRST202", "needs_setup"));
    render(<ManageApp page={schedulePage} api={api} />);
    expect(await screen.findByText(/needs its newest setup/)).toBeInTheDocument();
  });
});

describe("SignIn", () => {
  it("says the session lasts the page only off the staff app's own address", () => {
    const api = fakeApi(null, []);
    const { unmount } = render(<SignIn api={api} />);
    expect(screen.getByTestId("sign-in-memory-note")).toBeInTheDocument();
    unmount();
    render(<SignIn api={api} staysSignedIn />);
    expect(screen.queryByTestId("sign-in-memory-note")).not.toBeInTheDocument();
  });
});
