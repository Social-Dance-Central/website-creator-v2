/**
 * "Check setup" also shows guidance read from the festival project's PUBLIC auth settings
 * (SEC-APP-4 email abuse, SEC-APP-6 per-IP anonymous sign-in limit). It never fails the checklist.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PanelList } from "@/components/editor/shared/PanelList";
import { buildAppBackendGroup } from "../app-backend-group";
import { useAuthStore } from "@/store/auth-store";
import type { Page } from "@/types";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const PUBLISHED = "https://app.fest.es";
const PROJECT = "https://abcdefghijklmnopqrst.supabase.co";
const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

function routedFetch(settings: unknown, settingsStatus = 200) {
  return vi.fn((input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith(`${PROJECT}/auth/v1/settings`)) return json(settings, settingsStatus);
    return json({ items: [{ id: "schema", status: "ok", code: "ok", message: "ok", detail: "9" }] });
  });
}

async function openAndCheck(fetchImpl: ReturnType<typeof vi.fn>, extra: Record<string, unknown> = {}) {
  vi.stubGlobal("fetch", fetchImpl);
  const page = { id: "p1", app_mode: true, app_published_url: PUBLISHED, app_backend_url: PROJECT, app_backend_anon_key: "sb_publishable_anon", ...extra } as unknown as Page;
  render(<PanelList scope="auth-advisories">{buildAppBackendGroup(page, vi.fn())}</PanelList>);
  await userEvent.click(screen.getByText("App backend"));
  await userEvent.click(screen.getByRole("button", { name: "Check setup" }));
}

beforeEach(() => {
  localStorage.clear();
  useAuthStore.setState({ user: { id: "u1", email: "admin@fest.es" } } as never);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("auth advisories under Check setup", () => {
  it("reminds about the venue wifi limit and sign-in email abuse, with the dashboard setting to change", async () => {
    await openAndCheck(routedFetch({ external: { anonymous_users: true, email: true }, disable_signup: false }));
    const advice = within(await screen.findByTestId("auth-advisories"));
    expect(advice.getByText("Venue wifi limit")).toBeInTheDocument();
    expect(advice.getByText(/Rate limit for anonymous users/)).toBeInTheDocument();
    expect(advice.getByText("Sign-in email abuse")).toBeInTheDocument();
    expect(advice.getByText(/Rate limit for sending emails/)).toBeInTheDocument();
    expect(advice.queryByText("New sign-ups are turned off")).not.toBeInTheDocument();
  });

  it("recommends an 8-digit code that expires in 10–15 minutes (SEC-APP-9), also in the sign-in email steps", async () => {
    await openAndCheck(routedFetch({ external: { anonymous_users: true, email: true }, disable_signup: false }));
    const advice = within(await screen.findByTestId("auth-advisories"));
    expect(advice.getByText("Sign-in code length and expiry")).toBeInTheDocument();
    expect(advice.getByText(/set Email OTP Length to 8 and Email OTP Expiration to 600–900 seconds/)).toBeInTheDocument();
    expect(screen.getByTestId("otp-strength-advice")).toHaveTextContent("Authentication → Sign In / Providers → Email");
  });

  it("reminds to keep Secure email change on (SEC-APP-7)", async () => {
    await openAndCheck(routedFetch({ external: { anonymous_users: true, email: true }, disable_signup: false }));
    const advice = within(await screen.findByTestId("auth-advisories"));
    expect(advice.getByText("Secure email change")).toBeInTheDocument();
    expect(advice.getByText(/Keep Secure email change on \(Authentication → Sign In \/ Providers → Email\)/)).toBeInTheDocument();
  });

  it("warns when turning sign-ups off would also refuse anonymous sign-ins", async () => {
    await openAndCheck(routedFetch({ external: { anonymous_users: true, email: true }, disable_signup: true }));
    const advice = within(await screen.findByTestId("auth-advisories"));
    expect(advice.getByText("New sign-ups are turned off")).toBeInTheDocument();
  });

  it("shows no advice block when the settings cannot be read, and keeps the checklist", async () => {
    await openAndCheck(routedFetch({}, 500));
    expect(await screen.findByRole("list", { name: "Setup checklist" })).toBeInTheDocument();
    expect(screen.queryByTestId("auth-advisories")).not.toBeInTheDocument();
  });

  it("does not read the project's settings when no backend is saved", async () => {
    const fetchImpl = routedFetch({ external: { anonymous_users: true } });
    await openAndCheck(fetchImpl, { app_backend_url: undefined, app_backend_anon_key: undefined });
    expect(await screen.findByRole("list", { name: "Setup checklist" })).toBeInTheDocument();
    expect((fetchImpl.mock.calls as unknown[][]).some(([u]) => typeof u === "string" && u.includes("/auth/v1/settings"))).toBe(false);
    expect(screen.queryByTestId("auth-advisories")).not.toBeInTheDocument();
  });
});
