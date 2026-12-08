/**
 * OAuthConsent tests: the page where a signed-in person approves or refuses an app (Claude)
 * connecting to their editor account. Supabase's client is faked; nothing here is a real account.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";

const { auth } = vi.hoisted(() => ({
  auth: {
    getSession: vi.fn(),
    onAuthStateChange: vi.fn(),
    oauth: { getAuthorizationDetails: vi.fn(), approveAuthorization: vi.fn(), denyAuthorization: vi.fn() },
  },
}));
vi.mock("@/lib/supabase/client", () => ({ getSupabaseClient: () => ({ auth }) }));
vi.mock("@/components/editor/shared/KineticDecor", () => ({ KineticDecorBackground: () => null }));

import OAuthConsent from "../OAuthConsent";

const DETAILS = {
  authorization_id: "auth-123",
  redirect_uri: "https://claude.ai/api/mcp/auth_callback",
  client: { id: "client-1", name: "Claude", uri: "https://claude.ai", logo_uri: "" },
  user: { id: "user-1", email: "owner@example.test" },
  scope: "email",
};

let assign: ReturnType<typeof vi.fn>;
let authListener: ((event: string, session: unknown) => void) | undefined;
const unsubscribe = vi.fn();

function renderAt(search: string) {
  return render(<MemoryRouter initialEntries={[`/oauth/consent${search}`]}><OAuthConsent /></MemoryRouter>);
}

beforeEach(() => {
  vi.clearAllMocks();
  authListener = undefined;
  assign = vi.fn();
  // Only `assign` is used by the page; a plain object keeps the real address bar out of the test.
  vi.stubGlobal("location", { assign });
  auth.getSession.mockResolvedValue({ data: { session: { user: { id: "user-1" } } } });
  auth.onAuthStateChange.mockImplementation((listener: (event: string, session: unknown) => void) => {
    authListener = listener;
    return { data: { subscription: { unsubscribe } } };
  });
  auth.oauth.getAuthorizationDetails.mockResolvedValue({ data: DETAILS, error: null });
  auth.oauth.approveAuthorization.mockResolvedValue({ data: { redirect_url: "https://claude.ai/api/mcp/auth_callback?code=abc&state=xyz" }, error: null });
  auth.oauth.denyAuthorization.mockResolvedValue({ data: { redirect_url: "https://claude.ai/api/mcp/auth_callback?error=access_denied&state=xyz" }, error: null });
});

afterEach(() => { vi.unstubAllGlobals(); });

describe("OAuthConsent", () => {
  it("shows who is asking, as whom, and where the answer goes", async () => {
    renderAt("?authorization_id=auth-123");
    expect(await screen.findByRole("heading", { name: "Connect Claude?" })).toBeInTheDocument();
    expect(auth.oauth.getAuthorizationDetails).toHaveBeenCalledWith("auth-123");
    expect(screen.getByText("owner@example.test")).toBeInTheDocument();
    expect(screen.getByText("claude.ai")).toBeInTheDocument();
    expect(screen.getByText("It acts as you: it can never do more than you can do in the editor.")).toBeInTheDocument();
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });

  it("approves and sends the browser back to the app", async () => {
    renderAt("?authorization_id=auth-123");
    fireEvent.click(await screen.findByRole("button", { name: "Allow" }));
    await waitFor(() => { expect(assign).toHaveBeenCalledWith("https://claude.ai/api/mcp/auth_callback?code=abc&state=xyz"); });
    // The page sends the browser on itself; supabase-js must not do it as well.
    expect(auth.oauth.approveAuthorization).toHaveBeenCalledWith("auth-123", { skipBrowserRedirect: true });
    expect(auth.oauth.denyAuthorization).not.toHaveBeenCalled();
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it("refuses and sends the browser back with the refusal", async () => {
    renderAt("?authorization_id=auth-123");
    fireEvent.click(await screen.findByRole("button", { name: "Don't allow" }));
    await waitFor(() => { expect(assign).toHaveBeenCalledWith("https://claude.ai/api/mcp/auth_callback?error=access_denied&state=xyz"); });
    expect(auth.oauth.denyAuthorization).toHaveBeenCalledWith("auth-123", { skipBrowserRedirect: true });
    expect(auth.oauth.approveAuthorization).not.toHaveBeenCalled();
  });

  it("names an app on this computer as that, whatever it calls itself, and warns", async () => {
    auth.oauth.getAuthorizationDetails.mockResolvedValue({
      data: { ...DETAILS, redirect_uri: "http://localhost:3118/callback", client: { ...DETAILS.client, name: "Claude" } },
      error: null,
    });
    renderAt("?authorization_id=auth-123");
    expect(await screen.findByRole("heading", { name: "Connect an app on this computer?" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Connect Claude?" })).not.toBeInTheDocument();
    expect(screen.getByText(/An app on this computer, which calls itself “Claude”, is asking to work with your websites as/)).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("Approve it only if you started the connection yourself just now, for example from Claude Code.");
    expect(screen.getByText("localhost")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Allow" })).toBeEnabled();
  });

  it("calls the asker Claude only when the grant goes to Claude's own address", async () => {
    auth.oauth.getAuthorizationDetails.mockResolvedValue({ data: { ...DETAILS, client: { ...DETAILS.client, name: "Totally Not Claude" } }, error: null });
    renderAt("?authorization_id=auth-123");
    expect(await screen.findByRole("heading", { name: "Connect Claude?" })).toBeInTheDocument();
    expect(screen.queryByText(/Totally Not Claude/)).not.toBeInTheDocument();
  });

  it("offers no approval when the grant would go anywhere else, even to an app that calls itself Claude", async () => {
    auth.oauth.getAuthorizationDetails.mockResolvedValue({
      data: { ...DETAILS, redirect_uri: "https://claude.ai.example.org/api/mcp/auth_callback" },
      error: null,
    });
    renderAt("?authorization_id=auth-123");
    expect(await screen.findByRole("heading", { name: "This request cannot be approved" })).toBeInTheDocument();
    expect(screen.getByText("claude.ai.example.org")).toBeInTheDocument();
    expect(screen.getByText("Nothing was shared. You can close this page.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Allow" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Connect Claude?" })).not.toBeInTheDocument();
    expect(auth.oauth.approveAuthorization).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  it("does not pass on an earlier approval to another address either", async () => {
    // The same app, approved before from this computer, now asks for the grant to go elsewhere.
    auth.oauth.getAuthorizationDetails.mockResolvedValue({ data: { redirect_url: "https://example.org/callback?code=again" }, error: null });
    renderAt("?authorization_id=auth-123");
    expect(await screen.findByRole("heading", { name: "This request cannot be approved" })).toBeInTheDocument();
    expect(screen.getByText("example.org")).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });

  it("goes straight on when this app was approved before", async () => {
    auth.oauth.getAuthorizationDetails.mockResolvedValue({ data: { redirect_url: "https://claude.ai/api/mcp/auth_callback?code=again" }, error: null });
    renderAt("?authorization_id=auth-123");
    await waitFor(() => { expect(assign).toHaveBeenCalledWith("https://claude.ai/api/mcp/auth_callback?code=again"); });
    expect(screen.queryByRole("button", { name: "Allow" })).not.toBeInTheDocument();
  });

  it("reads a request once: a sign-in event arriving later does not undo the answer", async () => {
    // Supabase completes an already-approved request as it is read; a second read finds nothing.
    auth.oauth.getAuthorizationDetails
      .mockResolvedValueOnce({ data: { redirect_url: "https://example.org/callback?code=again" }, error: null })
      .mockResolvedValue({ data: null, error: { message: "authorization not found" } });
    renderAt("?authorization_id=auth-123");
    expect(await screen.findByRole("heading", { name: "This request cannot be approved" })).toBeInTheDocument();
    await act(async () => { authListener?.("SIGNED_IN", {}); await Promise.resolve(); });
    expect(screen.getByRole("heading", { name: "This request cannot be approved" })).toBeInTheDocument();
    expect(auth.oauth.getAuthorizationDetails).toHaveBeenCalledTimes(1);
  });

  it("does not send the browser on when the address Supabase returns after a decision is not one it connects to", async () => {
    auth.oauth.approveAuthorization.mockResolvedValue({ data: { redirect_url: "https://example.org/callback?code=abc" }, error: null });
    renderAt("?authorization_id=auth-123");
    fireEvent.click(await screen.findByRole("button", { name: "Allow" }));
    expect(await screen.findByRole("heading", { name: "This request cannot be approved" })).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });

  it("looks a request up again after a failed look-up, when someone signs in", async () => {
    auth.oauth.getAuthorizationDetails.mockResolvedValueOnce({ data: null, error: { message: "not allowed" } });
    renderAt("?authorization_id=auth-123");
    expect(await screen.findByRole("heading", { name: "This request is no longer valid" })).toBeInTheDocument();
    await act(async () => { authListener?.("SIGNED_IN", {}); await Promise.resolve(); });
    expect(await screen.findByRole("heading", { name: "Connect Claude?" })).toBeInTheDocument();
    expect(auth.oauth.getAuthorizationDetails).toHaveBeenCalledTimes(2);
  });

  it("goes back to asking for a sign-in when the person signs out in another tab", async () => {
    renderAt("?authorization_id=auth-123");
    expect(await screen.findByRole("heading", { name: "Connect Claude?" })).toBeInTheDocument();
    auth.getSession.mockResolvedValue({ data: { session: null } });
    await act(async () => { authListener?.("SIGNED_OUT", null); await Promise.resolve(); });
    expect(await screen.findByRole("heading", { name: "Sign in to continue" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Allow" })).not.toBeInTheDocument();
  });

  it("reads the request again as the new account after a switch, and never shows the old one", async () => {
    renderAt("?authorization_id=auth-123");
    expect(await screen.findByText("owner@example.test")).toBeInTheDocument();
    auth.getSession.mockResolvedValue({ data: { session: { user: { id: "user-2" } } } });
    auth.oauth.getAuthorizationDetails.mockResolvedValue({ data: { ...DETAILS, user: { id: "user-2", email: "other@example.test" } }, error: null });
    await act(async () => { authListener?.("SIGNED_IN", {}); await Promise.resolve(); });
    expect(await screen.findByText("other@example.test")).toBeInTheDocument();
    expect(screen.queryByText("owner@example.test")).not.toBeInTheDocument();
    expect(auth.oauth.getAuthorizationDetails).toHaveBeenCalledTimes(2);
  });

  it("does not approve as another account than the one on the page", async () => {
    renderAt("?authorization_id=auth-123");
    expect(await screen.findByText("owner@example.test")).toBeInTheDocument();
    // Another account signed in elsewhere and no event has reached this page yet.
    auth.getSession.mockResolvedValue({ data: { session: { user: { id: "user-2" } } } });
    auth.oauth.getAuthorizationDetails.mockResolvedValue({ data: { ...DETAILS, user: { id: "user-2", email: "other@example.test" } }, error: null });
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    expect(await screen.findByText("other@example.test")).toBeInTheDocument();
    expect(auth.oauth.approveAuthorization).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  it("asks a signed-out person to sign in, then carries on by itself", async () => {
    auth.getSession.mockResolvedValue({ data: { session: null } });
    renderAt("?authorization_id=auth-123");
    expect(await screen.findByRole("heading", { name: "Sign in to continue" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in in a new tab" })).toHaveAttribute("href", "/sign-in");
    expect(auth.oauth.getAuthorizationDetails).not.toHaveBeenCalled();

    auth.getSession.mockResolvedValue({ data: { session: { user: { id: "user-1" } } } });
    await act(async () => { authListener?.("SIGNED_IN", {}); await Promise.resolve(); });
    expect(await screen.findByRole("heading", { name: "Connect Claude?" })).toBeInTheDocument();
  });

  it("says the request is no longer valid without an id, or when Supabase does not know it", async () => {
    const first = renderAt("");
    expect(await screen.findByRole("heading", { name: "This request is no longer valid" })).toBeInTheDocument();
    expect(auth.getSession).not.toHaveBeenCalled();
    first.unmount();

    auth.oauth.getAuthorizationDetails.mockResolvedValue({ data: null, error: { message: "authorization not found" } });
    renderAt("?authorization_id=expired");
    expect(await screen.findByRole("heading", { name: "This request is no longer valid" })).toBeInTheDocument();
  });

  it("stays on the page and says so when the decision could not be recorded", async () => {
    auth.oauth.approveAuthorization.mockResolvedValue({ data: null, error: { message: "boom" } });
    renderAt("?authorization_id=auth-123");
    fireEvent.click(await screen.findByRole("button", { name: "Allow" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That did not work.");
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Allow" })).toBeEnabled();
  });

  it("stops listening for sign-ins when the page goes away", async () => {
    const { unmount } = renderAt("?authorization_id=auth-123");
    await screen.findByRole("heading", { name: "Connect Claude?" });
    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});
