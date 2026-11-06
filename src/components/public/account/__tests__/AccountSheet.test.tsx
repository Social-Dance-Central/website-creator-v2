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

  it("verifies a sign-in link once, and an expired link asks for a code", async () => {
    const api = fakeApi();
    render(<Harness api={api} linkToken="a1b2c3d4e5f6a7b8c9d0" />);
    expect(screen.getByText("Signing in…")).toBeInTheDocument();
    expect(await screen.findByRole("dialog", { name: "Your account" })).toBeInTheDocument();
    expect(api.verifyLink).toHaveBeenCalledTimes(1);

    const expired = fakeApi();
    expired.verifyLink.mockRejectedValueOnce(new AccountApiError("link_expired", 403, "x"));
    render(<Harness api={expired} linkToken="a1b2c3d4e5f6a7b8c9d0" />);
    expect(await screen.findByText(/This sign-in link has expired/)).toBeInTheDocument();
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

  it("opens on a sign-in link and removes its token from the address bar first", async () => {
    const fetchFn = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify({ error_code: "otp_expired" }), { status: 403 }));
    vi.stubGlobal("fetch", fetchFn);
    window.history.replaceState(null, "", "/#sdc-login=a1b2c3d4e5f6a7b8c9d0e1f2");
    render(<AppAccount backend={backend} home={false} syncBookmarks={false} />);
    await waitFor(() => { expect(screen.getByRole("dialog")).toBeInTheDocument(); });
    expect(window.location.hash).toBe("");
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
});
