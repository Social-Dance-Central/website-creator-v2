import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import { AccountSheet } from "../AccountSheet";
import { AccountButton } from "../AccountButton";
import { AppAccount } from "../AppAccount";
import { AccountApiError, type AccountApi, type AttendeeAccount } from "@/lib/public/attendee-account";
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
  it("signs up: email → code → name → the account, with the devices count", async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    render(<Harness api={api} />);
    expect(screen.getByRole("dialog", { name: "Sign in" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Email"), "Dancer@Fest.test");
    await user.click(screen.getByRole("button", { name: "Email me a code" }));
    expect(api.requestCode).toHaveBeenCalledWith("Dancer@Fest.test");
    expect(await screen.findByText(/We sent a code and a link to dancer@fest.test/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Code"), "123456");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(api.verifyCode).toHaveBeenCalledWith("dancer@fest.test", "123456");
    // A new account (no name yet) is asked for one.
    await user.type(await screen.findByLabelText("Your name"), "Ana");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(api.setDisplayName).toHaveBeenCalledWith("Ana");
    expect(await screen.findByRole("dialog", { name: "Your account" })).toBeInTheDocument();
    expect(screen.getByText("Ana")).toBeInTheDocument();
    expect(await screen.findByText("Devices with notifications: 2")).toBeInTheDocument();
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

  it("says, in the app's language, that an organizer's address cannot sign in here (SEC-APP-1)", async () => {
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

  it("a spent code whose sign-in could not be checked asks for a new code, focused (SEC-APP-2)", async () => {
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

  it("opens with the reason the device was signed out (an organizer's address, SEC-APP-1)", () => {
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

  describe("a sign-in link (SEC-APP-1)", () => {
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

    it("never switches accounts silently: on the tap it asks the client for a switch, which verifies the link first (SEC-APP-5)", async () => {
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

    it("a refused switch leaves the account signed in here and says why (SEC-APP-5)", async () => {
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

  it("opens on the link the exported head script already took out of the address bar, and verifies it only on a tap (SEC-APP-3)", async () => {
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

  it("signs a stored account out on load once its address is an organizer's, and opens the sheet to say so (SEC-APP-1)", async () => {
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
