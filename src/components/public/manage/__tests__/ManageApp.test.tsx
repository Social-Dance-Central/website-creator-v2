import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ManageApp } from "../ManageApp";
import { OrganizerApiError, type Attendee, type OrganizerApi, type OrganizerSession } from "@/lib/public/organizer-api";
import type { QrScannerOptions } from "@/lib/public/qr-scanner";
import type * as QrScannerModule from "@/lib/public/qr-scanner";

// The camera engine is exercised by its own tests; here a scan is "the engine decoded text".
const scanners: QrScannerOptions[] = [];
vi.mock("@/lib/public/qr-scanner", async () => {
  const actual = await vi.importActual<typeof QrScannerModule>("@/lib/public/qr-scanner");
  return {
    ...actual,
    startQrScanner: vi.fn((options: QrScannerOptions) => {
      scanners.push(options);
      options.onStatus?.("scanning");
      return Promise.resolve({ engine: "native" as const, hasTorch: () => true, setTorch: () => Promise.resolve(true), stop: vi.fn() });
    }),
  };
});

const ID = "7K3M9QX2";
const NEW_ID = "ZZZZZZZF";
const page = { title: "Fest", app_name: "Bachata Beyond", app_mode: true, app_backend_url: "https://abcdefghijklmnopqrst.supabase.co", app_backend_anon_key: "sb_publishable_x" };

function attendee(over: Partial<Attendee> = {}): Attendee {
  return { id: "a1", name: "Ana Dancer", email: "ana@x.test", ticket_id: "TT-1", wristband_id: ID, profile_public: true, photo_url: null, bio: null, instagram: null, website: null, notes: null, wristband_attached_at: null, updated_at: "2026-10-30T00:00:00Z", ...over };
}

function fakeApi(initial: OrganizerSession | null, rows: Attendee[], codes: string[] = []) {
  let session = initial;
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
    listCodes: vi.fn(() => Promise.resolve(codes.map((id) => ({ id, batch: "Batch 1", base_url: "https://social.fest.test", created_at: "" })))),
    createAttendee: vi.fn((input: Partial<Attendee>) => Promise.resolve(attendee({ id: "new", wristband_id: null, ticket_id: null, email: null, ...input }))),
    updateAttendee: vi.fn((id: string, input: Partial<Attendee>) => Promise.resolve(attendee({ ...rows.find((r) => r.id === id), ...input }))),
    deleteAttendee: vi.fn(() => Promise.resolve()),
    findByWristband: vi.fn(() => Promise.resolve(null)),
    attachWristband: vi.fn((id: string, wristbandId: string) => Promise.resolve(attendee({ ...rows.find((r) => r.id === id), wristband_id: wristbandId }))),
    detachWristband: vi.fn((id: string) => Promise.resolve(attendee({ ...rows.find((r) => r.id === id), wristband_id: null }))),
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
    expect(api.attachWristband).not.toHaveBeenCalled();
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
    expect(api.attachWristband).toHaveBeenCalledWith("a2", NEW_ID);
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
    api.attachWristband.mockRejectedValueOnce(new OrganizerApiError("conflict", 409, "This wristband is already attached to Zed."));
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
    expect(await screen.findByTestId("scan-result")).toHaveTextContent("Not a wristband code");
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
    // Organizers cannot make a profile public: read-only status, no checkbox (SEC-APP-6).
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
