/**
 * The "Check setup" checklist of the App backend group: the published app's health items are turned
 * into translated labels and fix instructions (one per id:code outcome), and the request's own
 * failure modes (rate limit, malformed body, network) each get their own message.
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

async function openAndCheck(fetchImpl: ReturnType<typeof vi.fn>) {
  vi.stubGlobal("fetch", fetchImpl);
  const page = { id: "p1", app_mode: true, app_published_url: PUBLISHED } as unknown as Page;
  render(<PanelList scope="setup-check">{buildAppBackendGroup(page, vi.fn())}</PanelList>);
  await userEvent.click(screen.getByText("App backend"));
  await userEvent.click(screen.getByRole("button", { name: "Check setup" }));
}

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

beforeEach(() => {
  localStorage.clear();
  useAuthStore.setState({ user: { id: "u1", email: "admin@fest.es" } } as never);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("checklist guidance", () => {
  // [item id, expected label, item status, code, detail, expected guidance fragment]
  it.each([
    ["config", "Backend settings in the published app", "fail", "not_configured", undefined, /Save the project URL and public key/],
    ["service_key", "Service key (Railway)", "fail", "not_secret", undefined, /holds a public key/],
    ["anon_key", "Public key", "fail", "rejected", undefined, /rejected this key/],
    ["anonymous_sign_ins", "Anonymous sign-ins", "fail", "disabled", undefined, /Turn on anonymous sign-ins/],
    ["anonymous_sign_ins", "Anonymous sign-ins", "fail", "unknown", undefined, /Couldn't confirm\. Check Supabase/],
    ["email_sign_in", "Email sign-in for organizers", "fail", "disabled", undefined, /Turn on the Email provider/],
    ["email_confirm", "Confirm email", "fail", "unknown", undefined, /Couldn't confirm\. Check Confirm email/],
    ["schema", "Database schema", "fail", "no_access", undefined, /may not read the app tables/],
    ["schema", "Database schema", "fail", "missing", undefined, /Run the setup SQL/],
    ["schema", "Database schema", "fail", "outdated", "4", /project is at version 4/],
    ["schema", "Database schema", "fail", "newer", "9", /newer version \(9\)/],
    ["rls", "Row-level security", "fail", "missing_tables", undefined, /Run the setup SQL/],
    ["rls", "Row-level security", "fail", "missing_function", undefined, /Run the setup SQL/],
    ["rls", "Row-level security", "fail", "disabled", "attendees, sessions", /off on: attendees, sessions/],
    ["push_keys", "Push keys", "fail", "missing_public", undefined, /Generate push keys above/],
    ["push_keys", "Push keys", "fail", "missing_private", undefined, /Set VAPID_PRIVATE_KEY/],
    ["push_keys", "Push keys", "fail", "invalid_private", undefined, /not a valid push private key/],
    ["push_keys", "Push keys", "fail", "mismatch", undefined, /doesn't match this site's push public key/],
    ["push_keys", "Push keys", "fail", "invalid_subject", undefined, /mailto: address or an https:\/\/ URL/],
    ["rls", "Row-level security", "fail", "timeout", undefined, /didn't answer/],
    ["rls", "Row-level security", "fail", "network", undefined, /didn't answer/],
    ["schema", "Database schema", "fail", "http_error", "HTTP 502", /Unexpected answer from the project \(HTTP 502\)/],
    ["schema", "Database schema", "fail", "redirect", "301", /Unexpected answer from the project \(301\)/],
    ["schema", "Database schema", "skip", "skipped", undefined, /Waiting on an item above/],
  ] as const)("%s/%s -> guidance", async (id, label, status, code, detail, guidance) => {
    await openAndCheck(vi.fn().mockReturnValue(json({ items: [{ id, status, code, message: "raw", detail }] })));
    const list = within(await screen.findByRole("list", { name: "Setup checklist" }));
    expect(list.getByText(label)).toBeInTheDocument();
    expect(list.getByText(guidance)).toBeInTheDocument();
  });

  it("falls back to the app's own message for an unknown code, and the raw id for an unknown item", async () => {
    await openAndCheck(vi.fn().mockReturnValue(json({ items: [{ id: "brand_new_check", status: "fail", code: "weird", message: "Something new went wrong" }] })));
    const list = within(await screen.findByRole("list", { name: "Setup checklist" }));
    expect(list.getByText("brand_new_check")).toBeInTheDocument();
    expect(list.getByText("Something new went wrong")).toBeInTheDocument();
  });

  it("shows passing items quietly: the project ref for config, the version for schema, nothing otherwise", async () => {
    await openAndCheck(vi.fn().mockReturnValue(json({
      items: [
        { id: "config", status: "ok", code: "ok", message: "ok", detail: "abcdefghijklmnopqrst" },
        { id: "schema", status: "ok", code: "ok", message: "ok", detail: "6" },
        { id: "rls", status: "ok", code: "ok", message: "ok" },
      ],
    })));
    const list = within(await screen.findByRole("list", { name: "Setup checklist" }));
    expect(list.getByText("abcdefghijklmnopqrst")).toBeInTheDocument();
    expect(list.getByText("Version 6")).toBeInTheDocument();
    expect(list.getAllByLabelText("Passed")).toHaveLength(3);
  });

  it("drops malformed items from the response", async () => {
    await openAndCheck(vi.fn().mockReturnValue(json({
      items: [
        { id: "config", status: "ok", code: "ok", message: "ok", detail: "ref" },
        { id: 7, status: "ok", code: "ok", message: "x" },
        { id: "schema", status: "maybe", code: "ok", message: "x" },
        { id: "rls", status: "ok", code: "ok", message: "x", detail: 5 },
        null,
      ],
    })));
    const list = within(await screen.findByRole("list", { name: "Setup checklist" }));
    expect(list.getByText("Backend settings in the published app")).toBeInTheDocument();
    expect(list.getAllByRole("listitem")).toHaveLength(1);
  });
});

describe("request failures", () => {
  it("tells the organizer to wait when the app rate-limits the check", async () => {
    await openAndCheck(vi.fn().mockReturnValue(Promise.resolve(new Response("slow down", { status: 429 }))));
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many checks");
  });

  it("explains a body with no items (older published site)", async () => {
    await openAndCheck(vi.fn().mockReturnValue(json({ items: [] })));
    expect(await screen.findByRole("alert")).toHaveTextContent("doesn't have the check yet");
  });

  it("explains an unreadable body", async () => {
    await openAndCheck(vi.fn().mockReturnValue(Promise.resolve(new Response("<html>not json</html>", { status: 200 }))));
    expect(await screen.findByRole("alert")).toHaveTextContent("doesn't have the check yet");
  });

  it("explains a network failure and lets the user retry", async () => {
    const fetchImpl = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockReturnValueOnce(json({ items: [{ id: "config", status: "ok", code: "ok", message: "ok", detail: "ref" }] }));
    await openAndCheck(fetchImpl);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't reach the published site");
    await userEvent.click(screen.getByRole("button", { name: "Check setup" }));
    expect(await screen.findByText("Backend settings in the published app")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
