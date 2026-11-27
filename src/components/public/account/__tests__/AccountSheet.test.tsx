import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import { AccountSheet } from "../AccountSheet";
import { AccountButton } from "../AccountButton";
import { AppAccount } from "../AppAccount";
import { AccountApiError, type AccountApi, type AttendeeAccount } from "@/lib/public/attendee-account";
import { PassApiError, type FestivalPass, type FriendTicket, type PassState } from "@/lib/public/attendee-pass";
import type { PublicScheduleTeam } from "@/lib/public/schedule";
import { useAttendeeAccount } from "@/hooks/public/use-attendee-account";
import { PublicLanguageProvider } from "@/components/public/PublicLanguageContext";

const DANCER: AttendeeAccount = { userId: "acc-1", email: "dancer@fest.test", displayName: "" };

/** An account client whose state the test drives (the real one is covered in attendee-account.test.ts). */
function fakeApi(start: AttendeeAccount | null = null) {
  let account = start;
  const listeners = new Set<() => void>();
  const set = (next: AttendeeAccount | null) => {
    account = next;
    for (const l of listeners) l();
  };
  const api = {
    get account() { return account; },
    onChange: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
    requestCode: vi.fn(async () => undefined),
    verifyCode: vi.fn(async () => { set(DANCER); return DANCER; }),
    verifyLink: vi.fn(async () => { const named = { ...DANCER, displayName: "Ana" }; set(named); return named; }),
    setDisplayName: vi.fn(async (name: string) => { const next = { ...DANCER, displayName: name }; set(next); return next; }),
    countDevices: vi.fn(async () => 2),
    // No festival pass on this project (before schema 14) unless a test says otherwise.
    pass: {
      load: vi.fn(async (): Promise<PassState | null> => null),
      choose: vi.fn(async (): Promise<PassState | null> => null),
      updateProfile: vi.fn<(profile: { public?: boolean; name: string; instagram: string }) => Promise<PassState | null>>(async () => null),
      // No friends' tickets (before schema 18) unless a test says otherwise.
      friends: vi.fn(async (): Promise<FriendTicket[] | null> => null),
      setFriendEmail: vi.fn<(attendeeId: string, email: string) => Promise<FriendTicket[] | null>>(async () => null),
    },
    signOut: vi.fn(async () => { set(null); }),
    pendingSignIn: vi.fn((): { email: string; at: number } | null => null),
  };
  return api as unknown as AccountApi & typeof api;
}

function Harness({ api, linkToken = null }: { api: AccountApi; linkToken?: string | null }) {
  const account = useAttendeeAccount(api);
  const [open, setOpen] = useState(true);
  return open ? <AccountSheet api={api} account={account} linkToken={linkToken} onClose={() => { setOpen(false); }} /> : <p>closed</p>;
}

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("AccountSheet", () => {
  it("signs up: email → code → name → the account", async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    render(<Harness api={api} />);
    expect(screen.getByRole("dialog", { name: "Sign in" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Email"), "Dancer@Fest.test");
    await user.click(screen.getByRole("button", { name: "Email me a code" }));
    expect(api.requestCode).toHaveBeenCalledWith("Dancer@Fest.test");
    expect(await screen.findByText("We sent a code to dancer@fest.test.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Code"), "123456");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(api.verifyCode).toHaveBeenCalledWith("dancer@fest.test", "123456");
    // A new account (no name yet) is asked for one.
    await user.type(await screen.findByLabelText("Your name"), "Ana");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(api.setDisplayName).toHaveBeenCalledWith("Ana");
    expect(await screen.findByRole("dialog", { name: "Your account" })).toBeInTheDocument();
    expect(screen.getByText("Ana")).toBeInTheDocument();
    // A project without the pass (the fake answers null): the name can still be changed.
    expect(await screen.findByRole("button", { name: "Change name" })).toBeInTheDocument();
  });

  it("reopens on the code step, not the email box, when a code was already sent from this app", async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    api.pendingSignIn.mockReturnValue({ email: "dancer@fest.test", at: Date.now() });
    render(<Harness api={api} />);
    expect(screen.getByText("We sent a code to dancer@fest.test.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Email")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Code"), "123456");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(api.verifyCode).toHaveBeenCalledWith("dancer@fest.test", "123456");
    expect(api.requestCode).not.toHaveBeenCalled();
  });

  it("shows why a code was refused and can send a new one", async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    api.verifyCode.mockRejectedValueOnce(new AccountApiError("code_wrong", 403, "x"));
    render(<Harness api={api} />);
    await user.type(screen.getByLabelText("Email"), "dancer@fest.test");
    await user.click(screen.getByRole("button", { name: "Email me a code" }));
    await user.type(await screen.findByLabelText("Code"), "111111");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That code is wrong or has expired");
    await user.click(screen.getByRole("button", { name: "Send a new code" }));
    expect(api.requestCode).toHaveBeenCalledTimes(2);
    expect(await screen.findByRole("status")).toHaveTextContent("New code sent.");
  });

  it("says, in the app's language, that an organizer's address cannot sign in here", async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    api.verifyCode.mockRejectedValueOnce(new AccountApiError("organizer_email", 200, "x"));
    render(<PublicLanguageProvider value="es"><Harness api={api} /></PublicLanguageProvider>);
    await user.type(screen.getByLabelText("Correo electrónico"), "org@fest.test");
    await user.click(screen.getByRole("button", { name: /código/ }));
    await user.type(await screen.findByLabelText("Código"), "111111");
    await user.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Esta dirección es de un organizador: usa otro correo para la app.");
  });

  it("a spent code whose sign-in could not be checked asks for a new code, focused", async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    api.verifyCode.mockRejectedValueOnce(new AccountApiError("check_failed", 0, "x"));
    render(<Harness api={api} />);
    await user.type(screen.getByLabelText("Email"), "dancer@fest.test");
    await user.click(screen.getByRole("button", { name: "Email me a code" }));
    await user.type(await screen.findByLabelText("Code"), "111111");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't finish signing you in, and that code or link can't be used again. Send yourself a new code.");
    await waitFor(() => { expect(screen.getByRole("button", { name: "Send a new code" })).toHaveFocus(); });
  });

  it("says check_failed in every app language", async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    api.verifyCode.mockRejectedValueOnce(new AccountApiError("check_failed", 0, "x"));
    render(<PublicLanguageProvider value="de"><Harness api={api} /></PublicLanguageProvider>);
    await user.type(screen.getByLabelText("E-Mail"), "dancer@fest.test");
    await user.click(screen.getByRole("button", { name: /Code/ }));
    await user.type(await screen.findByLabelText("Code"), "111111");
    await user.click(screen.getByRole("button", { name: "Anmelden" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Schick dir einen neuen Code.");
  });

  it("opens with the reason the device was signed out (an organizer's address)", () => {
    render(<PublicLanguageProvider value="es"><AccountSheet api={fakeApi()} account={null} initialError="organizer_signed_out" onClose={vi.fn()} /></PublicLanguageProvider>);
    expect(screen.getByRole("alert")).toHaveTextContent("Este correo ahora es de un organizador");
    expect(screen.getByLabelText("Correo electrónico")).toBeInTheDocument();
  });

  it("signs out only after confirming that this phone's schedule is removed", async () => {
    const user = userEvent.setup();
    const api = fakeApi({ ...DANCER, displayName: "Ana" });
    render(<Harness api={api} />);
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(screen.getByRole("dialog", { name: "Sign out of this phone?" })).toHaveTextContent("Your saved schedule is removed from this phone");
    expect(api.signOut).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(api.signOut).toHaveBeenCalled();
    expect(await screen.findByRole("dialog", { name: "Sign in" })).toBeInTheDocument();
  });

  describe("a sign-in link", () => {
    const TOKEN = "a1b2c3d4e5f6a7b8c9d0";

    it("never verifies on open: it asks, and verifies once on the tap", async () => {
      const user = userEvent.setup();
      const api = fakeApi();
      api.pendingSignIn.mockReturnValue({ email: "dancer@fest.test", at: Date.now() });
      render(<Harness api={api} linkToken={TOKEN} />);
      expect(screen.getByText("Sign in to this app as dancer@fest.test?")).toBeInTheDocument();
      expect(screen.queryByText(/was not requested in this app/)).not.toBeInTheDocument();
      await new Promise((r) => setTimeout(r, 20));
      expect(api.verifyLink).not.toHaveBeenCalled();
      await user.click(screen.getByRole("button", { name: "Sign in" }));
      expect(await screen.findByRole("dialog", { name: "Your account" })).toBeInTheDocument();
      expect(api.verifyLink).toHaveBeenCalledTimes(1);
      // The link must sign in the address this app asked for.
      expect(api.verifyLink).toHaveBeenCalledWith(TOKEN, { expectedEmail: "dancer@fest.test" });
    });

    it("warns about a link this app did not ask for (someone else's, another phone, an organizer screen)", async () => {
      const user = userEvent.setup();
      const api = fakeApi();
      render(<Harness api={api} linkToken={TOKEN} />);
      expect(screen.getByText(/This sign-in link was not requested in this app on this phone/)).toBeInTheDocument();
      expect(api.verifyLink).not.toHaveBeenCalled();
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.getByText("closed")).toBeInTheDocument();
      expect(api.verifyLink).not.toHaveBeenCalled();
    });

    it("never switches accounts silently: on the tap it asks the client for a switch, which verifies the link first", async () => {
      const user = userEvent.setup();
      const api = fakeApi({ ...DANCER, email: "other@fest.test", userId: "acc-0", displayName: "Bo" });
      api.pendingSignIn.mockReturnValue({ email: "dancer@fest.test", at: Date.now() });
      render(<Harness api={api} linkToken={TOKEN} />);
      expect(screen.getByText(/You are signed in as other@fest.test/)).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Sign out and continue" }));
      expect(await screen.findByRole("dialog", { name: "Your account" })).toBeInTheDocument();
      expect(api.verifyLink).toHaveBeenCalledWith(TOKEN, { expectedEmail: "dancer@fest.test", switchAccount: true });
      // The sheet never signs out before the link is known to work: the client does, after verifying.
      expect(api.signOut).not.toHaveBeenCalled();
    });

    it("a refused switch leaves the account signed in here and says why", async () => {
      const user = userEvent.setup();
      const api = fakeApi({ ...DANCER, email: "other@fest.test", userId: "acc-0", displayName: "Bo" });
      api.verifyLink.mockRejectedValueOnce(new AccountApiError("link_expired", 403, "x"));
      render(<Harness api={api} linkToken={TOKEN} />);
      await user.click(screen.getByRole("button", { name: "Sign out and continue" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("This sign-in link has expired");
      expect(screen.getByRole("dialog", { name: "Your account" })).toHaveTextContent("other@fest.test");
      expect(api.signOut).not.toHaveBeenCalled();
    });

    it("just shows the account when the link is for the account already signed in", () => {
      const api = fakeApi({ ...DANCER, displayName: "Ana" });
      api.pendingSignIn.mockReturnValue({ email: "dancer@fest.test", at: Date.now() });
      render(<Harness api={api} linkToken={TOKEN} />);
      expect(screen.getByRole("dialog", { name: "Your account" })).toBeInTheDocument();
      expect(api.verifyLink).not.toHaveBeenCalled();
    });

    it("an expired link, or one for another address, asks for a code", async () => {
      const user = userEvent.setup();
      const expired = fakeApi();
      expired.verifyLink.mockRejectedValueOnce(new AccountApiError("link_expired", 403, "x"));
      const { unmount } = render(<Harness api={expired} linkToken={TOKEN} />);
      await user.click(screen.getByRole("button", { name: "Sign in" }));
      expect(await screen.findByText(/This sign-in link has expired/)).toBeInTheDocument();
      expect(screen.getByLabelText("Email")).toBeInTheDocument();
      unmount();

      const other = fakeApi();
      other.verifyLink.mockRejectedValueOnce(new AccountApiError("link_other_account", 200, "x"));
      render(<Harness api={other} linkToken={TOKEN} />);
      await user.click(screen.getByRole("button", { name: "Sign in" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("This link is for another email address");
    });
  });

  it("closes with Escape and is accessible", async () => {
    const user = userEvent.setup();
    const { container } = render(<PublicLanguageProvider value="es"><Harness api={fakeApi()} /></PublicLanguageProvider>);
    expect(screen.getByRole("dialog", { name: "Inicia sesión" })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
    await user.keyboard("{Escape}");
    expect(screen.getByText("closed")).toBeInTheDocument();
  });
});

describe("AccountButton", () => {
  it("names the signed-in account, by name or else email", () => {
    const { rerender } = render(<AccountButton account={null} onOpen={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    rerender(<AccountButton account={DANCER} onOpen={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Your account (dancer@fest.test)" })).toBeInTheDocument();
    rerender(<AccountButton account={{ ...DANCER, displayName: "Ana" }} onOpen={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Your account (Ana)" })).toBeInTheDocument();
  });
});

describe("AppAccount", () => {
  const backend = { url: "https://abcdefghijklmnopqrst.supabase.co", anonKey: "k" };

  it("opens on a sign-in link, removes its token from the address bar first, and spends it only on a tap", async () => {
    const user = userEvent.setup();
    const fetchFn = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify({ error_code: "otp_expired" }), { status: 403 }));
    vi.stubGlobal("fetch", fetchFn);
    window.history.replaceState(null, "", "/#sdc-login=a1b2c3d4e5f6a7b8c9d0e1f2");
    render(<AppAccount backend={backend} home={false} syncBookmarks={false} />);
    await waitFor(() => { expect(screen.getByRole("dialog")).toBeInTheDocument(); });
    expect(window.location.hash).toBe("");
    // A mail scanner that runs the page spends nothing.
    await new Promise((r) => setTimeout(r, 20));
    expect(fetchFn).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText(/This sign-in link has expired/)).toBeInTheDocument();
    expect(JSON.parse(fetchFn.mock.calls[0]?.[1]?.body as string)).toEqual({ type: "email", token_hash: "a1b2c3d4e5f6a7b8c9d0e1f2" });
    vi.unstubAllGlobals();
  });

  it("opens on the link the exported head script already took out of the address bar, and verifies it only on a tap", async () => {
    const user = userEvent.setup();
    const fetchFn = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify({ error_code: "otp_expired" }), { status: 403 }));
    vi.stubGlobal("fetch", fetchFn);
    // What scaffold.ts's head script leaves: a clean address bar and the fragment in the handoff variable.
    window.history.replaceState(null, "", "/schedule");
    (window as unknown as Record<string, unknown>).__sdcLoginHash = "#sdc-login=a1b2c3d4e5f6a7b8c9d0e1f2";
    render(<AppAccount backend={backend} home={false} syncBookmarks={false} />);
    await waitFor(() => { expect(screen.getByRole("dialog")).toBeInTheDocument(); });
    expect((window as unknown as Record<string, unknown>).__sdcLoginHash).toBeUndefined();
    expect(window.location.pathname).toBe("/schedule");
    await new Promise((r) => setTimeout(r, 20));
    expect(fetchFn).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText(/This sign-in link has expired/)).toBeInTheDocument();
    expect(JSON.parse(fetchFn.mock.calls[0]?.[1]?.body as string)).toEqual({ type: "email", token_hash: "a1b2c3d4e5f6a7b8c9d0e1f2" });
    vi.unstubAllGlobals();
  });

  it("shows the account button on the home only", () => {
    const { rerender } = render(<AppAccount backend={backend} home syncBookmarks={false} />);
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    rerender(<AppAccount backend={backend} home={false} syncBookmarks={false} />);
    expect(screen.queryByRole("button", { name: "Sign in" })).not.toBeInTheDocument();
  });

  it("signs a stored account out on load once its address is an organizer's, and opens the sheet to say so", async () => {
    // Its own project: the page-wide shared clients are per project.
    const orgBackend = { url: "https://organizerbecomesxyz.supabase.co", anonKey: "k" };
    const payload = (claims: Record<string, unknown>) => btoa(JSON.stringify(claims)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const ACCOUNT = `h.${payload({ sub: "acc-1", is_anonymous: false })}.s`;
    const ANON = `h.${payload({ sub: "anon-1", is_anonymous: true })}.s`;
    localStorage.setItem("sdc-attendee-session:organizerbecomesxyz.supabase.co", JSON.stringify({ accessToken: ACCOUNT, refreshToken: "r", expiresAt: Math.floor(Date.now() / 1000) + 3600, userId: "acc-1" }));
    localStorage.setItem("sdc-attendee-account:organizerbecomesxyz.supabase.co", JSON.stringify({ userId: "acc-1", email: "staff@fest.test", displayName: "Ana" }));
    const fetchFn = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>(async (input) => {
      if (input.endsWith("/rest/v1/rpc/is_app_organizer")) return new Response("true", { status: 200, headers: { "content-type": "application/json" } });
      if (input.endsWith("/auth/v1/signup")) return new Response(JSON.stringify({ access_token: ANON, refresh_token: "ar", expires_in: 3600, user: { id: "anon-1" } }), { status: 200 });
      return new Response(null, { status: 204 });
    });
    vi.stubGlobal("fetch", fetchFn);
    try {
      expect(localStorage.getItem("sdc-attendee-session:organizerbecomesxyz.supabase.co")).toContain(ACCOUNT);
      render(<AppAccount backend={orgBackend} home syncBookmarks={false} />);
      expect(await screen.findByRole("alert")).toHaveTextContent("This email is now an organizer address, so it was signed out of the app on this phone.");
      expect(screen.getByRole("dialog", { name: "Sign in" })).toBeInTheDocument();
      await waitFor(() => { expect(fetchFn.mock.calls.some(([url]) => url.includes("/auth/v1/logout"))).toBe(true); });
      expect(localStorage.getItem("sdc-attendee-session:organizerbecomesxyz.supabase.co") ?? "").not.toContain(ACCOUNT);
    } finally {
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  });
});

describe("AccountSheet: the account home, team card and public profile (schemas 14–16)", () => {
  const SIGNED: AttendeeAccount = { userId: "acc-1", email: "maria@fest.test", displayName: "Maria" };
  const TEAMS: PublicScheduleTeam[] = [
    { id: "pir", name: "Piroufae", fullName: "The Piroufae Collective", color: "#1FAF7B", points: 145 } as PublicScheduleTeam,
    { id: "spin", name: "Spinvokers", fullName: "Spinvokers Syndicate", color: "#A558B7", points: 90 } as PublicScheduleTeam,
  ];
  const pass = (over: Partial<FestivalPass> = {}): FestivalPass => ({
    attendee_id: "p1", ref: "K7QX3M9", name: "Maria Garcia", kind: "ticket", team: "Spinvokers", wristband_id: null, checked_in_at: null, link_method: "email_auto", linked_at: "",
    profile_public: false, public_name: null, instagram: null, points: 12,
    tickets: [
      { source: "tickettailor", external_id: "TT-1", ticket_type: "Full Pass", pass_kind: "Full pass", status: "valid" },
      { source: "tickettailor", external_id: "TT-9", ticket_type: "Day pass", status: "void" },
    ],
    ...over,
  });

  it("shows the person, their team's points, the pass and the wristband, with little text; the pass opens its QR", async () => {
    const api = fakeApi(SIGNED);
    api.pass.load.mockResolvedValueOnce({ pass: pass(), candidates: [], newLink: true });
    const user = userEvent.setup();
    render(<AccountSheet api={api as unknown as AccountApi} account={SIGNED} teams={TEAMS} onClose={() => {}} />);
    const card = await screen.findByTestId("team-pass");
    expect(card).toHaveTextContent("Spinvokers");
    // No team points: the person's own, with an encouraging line.
    expect(card).not.toHaveTextContent("team points");
    expect(card).not.toHaveTextContent("90");
    expect(card).toHaveTextContent("Great work, keep it up!");
    // No ranking position on the card.
    expect(card).not.toHaveTextContent("#");
    expect(within(card).getByTestId("my-points")).toHaveTextContent("12points");
    expect(card).toHaveTextContent("Full pass");
    expect(card).not.toHaveTextContent("Day pass");
    expect(card).toHaveTextContent("Pick up your wristband at the entrance");
    // The desk code lives in the QR popup now; nobody unlinks their own ticket (admins do).
    expect(card).not.toHaveTextContent("K7Q-X3M9");
    expect(screen.queryByRole("button", { name: /Not you/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/follow you to every phone/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show my pass" }));
    const qr = await screen.findByTestId("pass-qr");
    await waitFor(() => { expect(qr.querySelector("svg")).not.toBeNull(); });
    const view = qr.parentElement as HTMLElement;
    expect(view).toHaveTextContent("Full pass");
    expect(view).toHaveTextContent("K7Q-X3M9");
    expect(view).toHaveTextContent("Show this at the entrance.");
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByTestId("team-pass")).toBeInTheDocument();
  });

  it("opens the full-screen profile from the team and points: its page when public, else the editor", async () => {
    const api = fakeApi(SIGNED);
    api.pass.load.mockResolvedValueOnce({ pass: pass({ wristband_id: "7K3M9QX2", profile_public: true }), candidates: [], newLink: false });
    const { unmount } = render(<AccountSheet api={api as unknown as AccountApi} account={SIGNED} teams={TEAMS} onClose={() => {}} />);
    const open = await screen.findByTestId("profile-open");
    expect(open).toHaveAttribute("href", "/7K3M9QX2");
    expect(open).toHaveTextContent("Spinvokers");
    expect(open).toHaveTextContent("12points");
    // The pass button stays its own target.
    expect(within(open).queryByTestId("pass-button")).not.toBeInTheDocument();
    unmount();

    // Private (or no wristband yet): the editor, with its preview.
    const user = userEvent.setup();
    api.pass.load.mockResolvedValueOnce({ pass: pass({ wristband_id: "7K3M9QX2" }), candidates: [], newLink: false });
    render(<AccountSheet api={api as unknown as AccountApi} account={SIGNED} teams={TEAMS} onClose={() => {}} />);
    const edit = await screen.findByTestId("profile-open");
    expect(edit.tagName).toBe("BUTTON");
    await user.click(edit);
    expect(screen.getByTestId("profile-card")).toBeInTheDocument();
  });

  it("leaves the card untappable on a project without public profiles", async () => {
    const api = fakeApi(SIGNED);
    api.pass.load.mockResolvedValueOnce({ pass: pass({ profile_public: undefined }), candidates: [], newLink: false });
    render(<AccountSheet api={api as unknown as AccountApi} account={SIGNED} teams={TEAMS} onClose={() => {}} />);
    await screen.findByTestId("team-pass");
    expect(screen.queryByTestId("profile-open")).not.toBeInTheDocument();
  });

  it("shows their own team's WhatsApp group under the points, only when their team has one", async () => {
    const api = fakeApi(SIGNED);
    const withGroups = [
      { ...TEAMS[0], groupUrl: "https://chat.whatsapp.com/OtherTeam12345" },
      { ...TEAMS[1], groupUrl: "https://chat.whatsapp.com/AbCdEfGhIj123" },
    ] as PublicScheduleTeam[];
    api.pass.load.mockResolvedValueOnce({ pass: pass(), candidates: [], newLink: false });
    const { unmount } = render(<AccountSheet api={api as unknown as AccountApi} account={SIGNED} teams={withGroups} onClose={() => {}} />);
    const group = await screen.findByTestId("team-group");
    // Spinvokers' own group, never the other team's.
    expect(group).toHaveAttribute("href", "https://chat.whatsapp.com/AbCdEfGhIj123");
    expect(group).toHaveAttribute("target", "_blank");
    expect(group).toHaveAttribute("rel", "noopener noreferrer");
    expect(group).toHaveTextContent("Spinvokers WhatsApp group");
    // A row like the friends' tickets one: no WhatsApp green, no glow.
    expect(group.innerHTML).not.toContain("25D366");
    // Right under the points card.
    expect(screen.getByTestId("team-pass").nextElementSibling).toBe(group);
    unmount();

    api.pass.load.mockResolvedValueOnce({ pass: pass(), candidates: [], newLink: false });
    render(<AccountSheet api={api as unknown as AccountApi} account={SIGNED} teams={TEAMS} onClose={() => {}} />);
    await screen.findByTestId("team-pass");
    expect(screen.queryByTestId("team-group")).not.toBeInTheDocument();
  });

  it("cheers a person without points yet", async () => {
    const api = fakeApi(SIGNED);
    api.pass.load.mockResolvedValueOnce({ pass: pass({ points: 0 }), candidates: [], newLink: false });
    render(<AccountSheet api={api as unknown as AccountApi} account={SIGNED} teams={TEAMS} onClose={() => {}} />);
    expect(await screen.findByTestId("team-pass")).toHaveTextContent("Your first points are waiting. Go for it!");
  });

  it("switches the public profile on, and edits it with a live preview", async () => {
    const api = fakeApi(SIGNED);
    api.pass.load.mockResolvedValueOnce({ pass: pass(), candidates: [], newLink: false });
    api.pass.updateProfile.mockImplementation(async (p: { public?: boolean; name: string; instagram: string }) => ({
      pass: pass({ profile_public: p.public ?? true, public_name: p.name || null, instagram: p.instagram.replace(/^@/, "") || null }), candidates: [], newLink: false,
    }));
    const user = userEvent.setup();
    render(<AccountSheet api={api as unknown as AccountApi} account={SIGNED} teams={TEAMS} onClose={() => {}} />);
    const toggle = await screen.findByRole("switch", { name: "Public profile" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    await user.click(toggle);
    expect(api.pass.updateProfile).toHaveBeenCalledWith({ public: true, name: "", instagram: "" });
    await waitFor(() => { expect(screen.getByRole("switch", { name: "Public profile" })).toHaveAttribute("aria-checked", "true"); });

    await user.click(screen.getByRole("button", { name: "Edit profile" }));
    const preview = screen.getByTestId("profile-card");
    expect(preview).toHaveTextContent("Maria");
    expect(preview).toHaveTextContent("Spinvokers Syndicate");
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Maria G.");
    await user.type(screen.getByLabelText("Instagram"), "https://instagram.com/maria.dances");
    // The preview (like the public profile) shows the first name only; the full name is still saved.
    expect(preview).toHaveTextContent("Maria");
    expect(preview).not.toHaveTextContent("Maria G.");
    expect(preview).toHaveTextContent("@maria.dances");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(api.pass.updateProfile).toHaveBeenLastCalledWith({ name: "Maria G.", instagram: "https://instagram.com/maria.dances" });
    expect(api.setDisplayName).toHaveBeenCalledWith("Maria G.");
    expect(await screen.findByTestId("account-home")).toBeInTheDocument();
  });

  it("says when the Instagram handle is refused", async () => {
    const api = fakeApi(SIGNED);
    api.pass.load.mockResolvedValueOnce({ pass: pass(), candidates: [], newLink: false });
    api.pass.updateProfile.mockRejectedValueOnce(new PassApiError(400, "bad_instagram"));
    const user = userEvent.setup();
    render(<AccountSheet api={api as unknown as AccountApi} account={SIGNED} teams={TEAMS} onClose={() => {}} />);
    await user.click(await screen.findByRole("button", { name: "Edit profile" }));
    await user.type(screen.getByLabelText("Instagram"), "not a handle");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That isn't an Instagram handle.");
  });

  it("asks which ticket is theirs when several were bought with the email", async () => {
    const api = fakeApi(SIGNED);
    api.pass.load.mockResolvedValueOnce({ pass: null, newLink: false, candidates: [
      { attendee_id: "p1", name: "Alex Smith", ticket_types: ["Full pass"] },
      { attendee_id: "p2", name: "Maria Garcia", ticket_types: ["Full pass", "Party"] },
    ] });
    api.pass.choose.mockResolvedValueOnce({ pass: pass({ link_method: "email_chosen", wristband_id: "7K3M9QX2" }), candidates: [], newLink: true });
    const user = userEvent.setup();
    render(<AccountSheet api={api as unknown as AccountApi} account={SIGNED} teams={TEAMS} onClose={() => {}} />);
    expect(await screen.findByText("Which ticket is yours?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Maria Garcia\s*Full pass, Party/ }));
    expect(api.pass.choose).toHaveBeenCalledWith("p2");
    expect(await screen.findByText("Wristband 7K3M9QX2")).toBeInTheDocument();
  });

  it("after choosing, gives the other tickets bought with the email to friends' emails", async () => {
    const api = fakeApi(SIGNED);
    let friends: FriendTicket[] = [
      { attendee_id: "p2", name: "Alex Smith", ticket_types: ["Full pass"], email: null, in_app: false },
      { attendee_id: "p3", name: "Sam Lee", ticket_types: ["Battle pass"], email: "sam@fest.test", in_app: true },
    ];
    api.pass.load.mockResolvedValueOnce({ pass: pass(), candidates: [], newLink: false });
    api.pass.friends.mockImplementation(async () => friends);
    api.pass.setFriendEmail.mockImplementation(async (id: string, email: string) => {
      if (email === "nope") throw new PassApiError(400, "bad_email");
      if (email === "maria@fest.test") throw new PassApiError(400, "own_email");
      friends = friends.map((f) => (f.attendee_id === id ? { ...f, email: email.trim().toLowerCase() || null } : f));
      return friends;
    });
    const user = userEvent.setup();
    render(<AccountSheet api={api as unknown as AccountApi} account={SIGNED} teams={TEAMS} onClose={() => {}} />);
    const row = await screen.findByRole("button", { name: /Add emails to your friends' tickets/ });
    expect(row).toHaveTextContent("2");
    expect(api.pass.friends).toHaveBeenCalledTimes(1);
    await user.click(row);
    expect(screen.getByText("Your friends' tickets")).toBeInTheDocument();
    // A friend already in the app: no box to change.
    expect(screen.getByText("In the app")).toBeInTheDocument();
    expect(screen.queryByLabelText("Email of Sam Lee")).not.toBeInTheDocument();
    const box = screen.getByLabelText("Email of Alex Smith");
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    await user.type(box, "nope");
    await user.click(save);
    expect(await screen.findByRole("alert")).toHaveTextContent("That isn't an email address.");
    await user.clear(box);
    await user.type(box, "maria@fest.test");
    await user.click(save);
    expect(await screen.findByRole("alert")).toHaveTextContent("That's your own email: use your friend's.");
    await user.clear(box);
    await user.type(box, "Alex@Fest.test");
    await user.click(save);
    expect(api.pass.setFriendEmail).toHaveBeenLastCalledWith("p2", "Alex@Fest.test");
    expect(await screen.findByRole("status")).toHaveTextContent("Saved");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByTestId("team-pass")).toBeInTheDocument();
  });

  it("shows no friends' tickets row without other tickets, or on an older project", async () => {
    const api = fakeApi(SIGNED);
    api.pass.load.mockResolvedValueOnce({ pass: pass(), candidates: [], newLink: false });
    api.pass.friends.mockResolvedValueOnce([]);
    render(<AccountSheet api={api as unknown as AccountApi} account={SIGNED} teams={TEAMS} onClose={() => {}} />);
    await screen.findByTestId("team-pass");
    await waitFor(() => { expect(api.pass.friends).toHaveBeenCalled(); });
    expect(screen.queryByTestId("friend-tickets-button")).not.toBeInTheDocument();
  });

  it("shows only the name on a project without the pass, and says so when it can't load", async () => {
    const api = fakeApi(SIGNED);
    const { unmount } = render(<AccountSheet api={api as unknown as AccountApi} account={SIGNED} onClose={() => {}} />);
    await waitFor(() => { expect(api.pass.load).toHaveBeenCalled(); });
    await waitFor(() => { expect(screen.queryByText("Looking for your ticket…")).not.toBeInTheDocument(); });
    expect(screen.queryByTestId("team-pass")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change name" })).toBeInTheDocument();
    unmount();
    api.pass.load.mockRejectedValueOnce(new Error("HTTP 500"));
    render(<AccountSheet api={api as unknown as AccountApi} account={SIGNED} onClose={() => {}} />);
    expect(await screen.findByText("Couldn't load your pass. Try again later.")).toBeInTheDocument();
  });
});
