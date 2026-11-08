import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PanelList } from "@/components/editor/shared/PanelList";
import { buildAppBackendGroup } from "../app-backend-group";
import { useAuthStore } from "@/store/auth-store";
import type { Page } from "@/types";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/editor/vapid-keys", () => ({
  generateVapidKeyPair: vi.fn().mockResolvedValue({ publicKey: `B${"A".repeat(86)}`, privateKey: "P".repeat(43) }),
}));

const REF_URL = "https://abcdefghijklmnopqrst.supabase.co";
const SECRET_JWT = `x.${Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url")}.y`;

function renderGroup(overrides: Partial<Page> = {}, updatePage = vi.fn()) {
  const page = { id: "p1", app_mode: true, ...overrides } as unknown as Page;
  render(<PanelList scope="app-backend-test">{buildAppBackendGroup(page, updatePage)}</PanelList>);
  return { updatePage };
}

async function open() {
  await userEvent.click(screen.getByText("App backend"));
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  useAuthStore.setState({ user: { id: "u1", email: "Admin@Fest.es" } } as never);
  vi.unstubAllGlobals();
});

describe("App backend group", () => {
  it("gives copyable SMTP settings and the code template for organizer sign-in emails", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderGroup({ app_name: "Bachata Beyond" });
    await open();
    const section = screen.getByTestId("sign-in-email-setup");
    expect(section).toHaveTextContent("noreply@socialdancecentral.com");
    expect(section).toHaveTextContent("Bachata Beyond · Social Dance Central");
    expect(section).toHaveTextContent("smtp.resend.com");
    expect(section).toHaveTextContent("465");
    const steps = screen.getByTestId("template-steps");
    expect(steps).toHaveTextContent("Confirm signup");
    expect(steps).toHaveTextContent("Magic Link");
    expect(steps).toHaveTextContent("every sign-in after the first");
    const help = screen.getByTestId("template-troubleshooting");
    expect(help).toHaveTextContent('"Confirm your email address": the Confirm signup template');
    expect(help).toHaveTextContent('"Your sign-in link" or "Magic Link": the Magic Link template');
    await userEvent.click(screen.getByRole("button", { name: "Copy Host" }));
    expect(writeText).toHaveBeenLastCalledWith("smtp.resend.com");
    await userEvent.click(screen.getByRole("button", { name: "Copy subject" }));
    expect(writeText).toHaveBeenLastCalledWith("Your Bachata Beyond sign-in code");
    await userEvent.click(screen.getByRole("button", { name: "Copy email body" }));
    expect(writeText).toHaveBeenLastCalledWith(expect.stringContaining("{{ .Token }}"));
  });

  it("with the Accounts plugin, the email carries the attendee sign-in link and the setup lists the URL settings", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderGroup({ app_name: "Bachata Beyond", app_accounts: true, app_published_url: "https://app.fest.test" });
    await open();
    const attendee = screen.getByTestId("attendee-sign-in-setup");
    expect(attendee).toHaveTextContent("Site URL");
    expect(attendee).toHaveTextContent("https://app.fest.test/**");
    expect(attendee).toHaveTextContent("Rate limit for sending emails");
    await userEvent.click(screen.getByRole("button", { name: "Copy email body" }));
    expect(writeText).toHaveBeenLastCalledWith(expect.stringContaining("{{ .SiteURL }}#sdc-login={{ .TokenHash }}"));
    await userEvent.click(screen.getByRole("button", { name: "Copy Redirect URL" }));
    expect(writeText).toHaveBeenLastCalledWith("https://app.fest.test/**");
  });

  it("writes the email in the page's default language", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderGroup({ app_name: "Bachata Beyond", app_accounts: true, default_language: "es" });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Copy subject" }));
    expect(writeText).toHaveBeenLastCalledWith("Tu código de acceso a Bachata Beyond");
    await userEvent.click(screen.getByRole("button", { name: "Copy email body" }));
    expect(writeText).toHaveBeenLastCalledWith(expect.stringContaining("<h2>Inicia sesión en Bachata Beyond</h2>"));
    expect(writeText).toHaveBeenLastCalledWith(expect.stringContaining("{{ .Token }}"));
  });

  it("without the Accounts plugin there are no attendee sign-in steps and no link in the email", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderGroup({ app_published_url: "https://app.fest.test" });
    await open();
    expect(screen.queryByTestId("attendee-sign-in-setup")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Copy email body" }));
    expect(writeText).toHaveBeenLastCalledWith(expect.not.stringContaining("sdc-login"));
  });

  it("names the sign-in email sender by the ONE app-identity rule (blank app name -> plain-text title)", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderGroup({ app_name: " <b> </b> ", title: "**Beyond** &amp; Friends" });
    await open();
    expect(screen.getByTestId("sign-in-email-setup")).toHaveTextContent("Beyond & Friends · Social Dance Central");
    await userEvent.click(screen.getByRole("button", { name: "Copy subject" }));
    expect(writeText).toHaveBeenLastCalledWith("Your Beyond & Friends sign-in code");
  });

  it("explains where to get the service key and where it goes", async () => {
    renderGroup();
    await open();
    const howto = screen.getByTestId("service-key-howto");
    expect(howto).toHaveTextContent("How to get APP_SUPABASE_SERVICE_KEY");
    expect(howto).toHaveTextContent("Project Settings → API Keys");
    expect(howto).toHaveTextContent("sb_secret_");
    expect(howto).toHaveTextContent("service_role");
    expect(howto).toHaveTextContent("Variables → New Variable");
  });

  it("summarises the connection by project ref", () => {
    renderGroup({ app_backend_url: REF_URL });
    expect(screen.getByText("abcdefghijklmnopqrst")).toBeInTheDocument();
  });

  it("commits only a valid Supabase project URL, normalised to its origin", async () => {
    const { updatePage } = renderGroup();
    await open();
    const input = screen.getByLabelText("Project URL");
    fireEvent.change(input, { target: { value: "https://example.com" } });
    expect(updatePage).not.toHaveBeenCalled();
    expect(screen.getByText(/Enter the project URL/)).toBeInTheDocument();
    fireEvent.change(input, { target: { value: `${REF_URL}/` } });
    expect(updatePage).toHaveBeenLastCalledWith({ app_backend_url: REF_URL });
  });

  it("never stores a secret key as the public key", async () => {
    const { updatePage } = renderGroup();
    await open();
    const input = screen.getByLabelText("Public (anon) key");
    fireEvent.change(input, { target: { value: "sb_secret_abc" } });
    fireEvent.change(input, { target: { value: SECRET_JWT } });
    expect(updatePage).not.toHaveBeenCalled();
    expect(screen.getByText(/This is a SECRET key/)).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "sb_publishable_abc" } });
    expect(updatePage).toHaveBeenLastCalledWith({ app_backend_anon_key: "sb_publishable_abc" });
  });

  it("shows the generated private key once and saves only the public key", async () => {
    const { updatePage } = renderGroup();
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Generate push keys" }));
    expect(await screen.findByDisplayValue("P".repeat(43))).toBeInTheDocument();
    expect(updatePage).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: /use these keys/ }));
    expect(updatePage).toHaveBeenCalledWith({ app_push_public_key: `B${"A".repeat(86)}` });
    expect(updatePage.mock.calls.flat().some((u) => JSON.stringify(u).includes("P".repeat(43)))).toBe(false);
    expect(screen.queryByDisplayValue("P".repeat(43))).not.toBeInTheDocument();
  });

  it("asks before regenerating existing push keys", async () => {
    renderGroup({ app_push_public_key: `B${"A".repeat(86)}` });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Regenerate push keys" }));
    expect(await screen.findByText("Regenerate push keys?")).toBeInTheDocument();
    // Schema 9+: attendees keep their permission and the app re-subscribes on the next open.
    expect(screen.getByText(/Nobody has to allow notifications again/)).toBeInTheDocument();
    expect(screen.queryByText(/then have to allow notifications again/)).not.toBeInTheDocument();
  });

  it("copies the setup SQL with the admin as first organizer", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderGroup();
    await open();
    const button = screen.getByRole("button", { name: "Copy setup SQL" });
    await waitFor(() => { expect(button).toBeEnabled(); });
    await userEvent.click(button);
    const sql = String(writeText.mock.calls[0]?.[0]);
    expect(sql).toContain("create table if not exists public.push_subscriptions");
    expect(sql.trimEnd().endsWith("insert into public.app_organizers (email) values ('admin@fest.es') on conflict (email) do nothing;")).toBe(true);
  });

  it("commits only an https published app address, normalised to its origin", async () => {
    const { updatePage } = renderGroup();
    await open();
    const input = screen.getByLabelText("Published app address");
    fireEvent.change(input, { target: { value: "http://app.fest.es" } });
    expect(screen.getByText(/Use an https address/)).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "https://app.fest.es/schedule" } });
    expect(screen.getByText(/without a path/)).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "app.fest.es" } });
    expect(screen.getByText(/Enter the full address/)).toBeInTheDocument();
    expect(updatePage).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "https://App.Fest.es/" } });
    expect(updatePage).toHaveBeenLastCalledWith({ app_published_url: "https://app.fest.es" });
    fireEvent.change(input, { target: { value: "" } });
    expect(updatePage).toHaveBeenLastCalledWith({ app_published_url: "" });
  });

  it("shows the staff app address only with the QR code wristbands plugin on", async () => {
    renderGroup();
    await open();
    expect(screen.queryByLabelText("Staff app address")).not.toBeInTheDocument();
  });

  it("commits only an https staff app address that differs from the published app", async () => {
    const { updatePage } = renderGroup({ app_wristbands: true, app_published_url: "https://app.fest.es" });
    await open();
    const input = screen.getByLabelText("Staff app address");
    fireEvent.change(input, { target: { value: "http://staff.fest.es" } });
    expect(screen.getByText(/Use an https address/)).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "https://APP.fest.es/" } });
    expect(screen.getByText("Use a different address from the published app.")).toBeInTheDocument();
    expect(updatePage).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "https://Staff.Fest.es/" } });
    expect(updatePage).toHaveBeenLastCalledWith({ app_manage_url: "https://staff.fest.es" });
    fireEvent.blur(input);
    expect(input).toHaveValue("https://staff.fest.es");
    fireEvent.change(input, { target: { value: "" } });
    expect(updatePage).toHaveBeenLastCalledWith({ app_manage_url: "" });
  });

  it("'Use the site address' fills the published app address from the canonical URL's origin", async () => {
    const { updatePage } = renderGroup({ canonical_url: "https://bachata-beyond-2026-production.up.railway.app/en/home" });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Use the site address" }));
    expect(screen.getByLabelText("Published app address")).toHaveValue("https://bachata-beyond-2026-production.up.railway.app");
    expect(updatePage).toHaveBeenCalledTimes(1);
    expect(updatePage).toHaveBeenLastCalledWith({ app_published_url: "https://bachata-beyond-2026-production.up.railway.app" });
  });

  it("offers 'Use the site address' only for an https canonical URL", async () => {
    renderGroup({ canonical_url: "http://app.fest.es" });
    await open();
    expect(screen.getByRole("button", { name: "Use the site address" })).toBeDisabled();
  });

  it("checks the PUBLISHED site's health endpoint and renders the checklist", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      configured: true,
      items: [
        { id: "config", status: "ok", code: "ok", message: "ok", detail: REF_URL },
        { id: "service_key", status: "fail", code: "missing", message: "x" },
        { id: "schema", status: "skip", code: "skipped", message: "x" },
      ],
    }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    // The check asks the published app address, not the (editable) canonical URL.
    renderGroup({ app_published_url: "https://app.fest.es", canonical_url: "https://www.fest.es/some/page" });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Check setup" }));
    expect(await screen.findByText("Service key (Railway)")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("https://app.fest.es/api/v1/app-backend/health", expect.objectContaining({ credentials: "omit" }));
    expect(screen.getByText(/Set APP_SUPABASE_SERVICE_KEY/)).toBeInTheDocument();
    expect(screen.getByLabelText("Failed")).toBeInTheDocument();
    expect(screen.getByLabelText("Skipped")).toBeInTheDocument();
  });

  it("fails the checklist with the fix when the festival project has Confirm email off", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      configured: true,
      items: [
        { id: "email_sign_in", status: "ok", code: "ok", message: "ok" },
        { id: "email_confirm", status: "fail", code: "autoconfirm", message: "x" },
      ],
    }), { status: 200, headers: { "content-type": "application/json" } })));
    renderGroup({ app_published_url: "https://app.fest.es" });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Check setup" }));
    expect(await screen.findByText("Confirm email")).toBeInTheDocument();
    expect(screen.getByText(/Turn on Confirm email in Supabase → Authentication → Sign In \/ Providers → Email/)).toBeInTheDocument();
    expect(screen.getByLabelText("Failed")).toBeInTheDocument();
  });

  it("explains when the published site has no health endpoint yet", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>", { status: 404 })));
    renderGroup({ app_published_url: "https://app.fest.es" });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Check setup" }));
    expect(await screen.findByText(/doesn't have the check yet/)).toBeInTheDocument();
  });

  it("asks for the published app address before checking the setup", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderGroup({ canonical_url: "https://app.fest.es" });
    await open();
    expect(screen.getByText("Set the published app address above to check the setup.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check setup" })).toBeDisabled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
