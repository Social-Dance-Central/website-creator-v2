/**
 * @file app-backend-group.tsx
 * @description Builds AdvancedPanel's "App backend" PanelGroup (admin-only, shown
 * only in app mode): connects a festival app to its OWN Supabase project
 * (supabase-app/README.md). The page stores only the public half — project URL,
 * anon key, push public key — plus the published app's address
 * (`app_published_url`), all admin-only (collab server + database trigger);
 * secrets never touch the editor:
 * - push keys are generated in the browser (WebCrypto) and the private key is
 *   shown once for the admin to copy into the published app's Railway variables;
 * - the service key is pasted straight into Railway;
 * - the published app's address is the ONLY place the Notifications tab sends the
 *   organizer's festival access token ("Send now" / "Clean"); "Use the site
 *   address" merely fills it from the canonical URL's origin;
 * - "Check setup" asks the PUBLISHED app (`/api/v1/app-backend/health` at the
 *   published app's address) from the browser — no editor-server proxy, so no
 *   SSRF surface and no editor dependency.
 * Returned as a plain `<PanelGroup>` element for the same reason as
 * `ownership-group.tsx`; the stateful body is a component.
 */
import { useEffect, useState } from "react";
import { useDraftField } from "@/hooks/editor/use-draft-field";
import { CheckCircle2, CircleDashed, Copy, ExternalLink, KeyRound, Loader2, Mail, ServerCog, XCircle, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { isChunkLoadError, reloadForFreshChunks } from "@/lib/lazy-with-reload";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { PanelGroup, PanelEyebrow } from "@/components/editor/shared/PanelGroup";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { i18nextEditor } from "@/i18n/i18n";
import { useAuthStore } from "@/store/auth-store";
import { resolveAppIdentity } from "@shared/app-identity";
import { classifySupabaseKey, isPublicAnonKey, isVapidPublicKey, parseAppBackendUrl, parsePublishedAppUrl } from "@shared/app-backend";
import { withFirstOrganizer } from "@/lib/editor/app-backend-setup";
import { SIGN_IN_EMAIL_SMTP, signInCodeEmail, signInSenderName } from "@/lib/editor/app-backend-email";
import { generateVapidKeyPair, type VapidKeyPair } from "@/lib/editor/vapid-keys";
import { fetchAuthAdvisories, type AuthAdvisoryId } from "@/lib/editor/auth-advisories";
import { appBackendFromPage } from "@/lib/public/app-backend-public";
import { pluginSwitch } from "@shared/app-plugins";
import type { Page } from "@/types";
import { PanelNote, panelNoteClass } from "@/components/editor/shared/PanelNote";
import { PanelCallout } from "@/components/editor/shared/PanelCallout";

const t = (key: string, options?: Record<string, unknown>) => i18nextEditor.t(key, options);
const SUPABASE_DASHBOARD = "https://supabase.com/dashboard";
const RESEND_API_KEYS = "https://resend.com/api-keys";
const allowLocalDev = import.meta.env.DEV;
/** The published site's app-backend health check calls the festival project several times. */
const APP_BACKEND_HEALTH_TIMEOUT_MS = 30_000;

export function buildAppBackendGroup(page: Page, updatePage: (updates: Partial<Page>) => void) {
  const url = parseAppBackendUrl(page.app_backend_url ?? "", { allowLocalDev });
  return (
    <PanelGroup
      key="app-backend"
      id="app-backend"
      title={t("App backend")}
      summary={url.ok ? new URL(url.origin).hostname.split(".")[0] ?? t("Connected") : t("Not connected")}
      icon={ServerCog}
    >
      <AppBackendSettings page={page} updatePage={updatePage} />
    </PanelGroup>
  );
}

function copy(text: string, done: string): void {
  void navigator.clipboard.writeText(text).then(
    () => { toast.success(done); },
    () => { toast.error(t("Couldn't copy to the clipboard")); },
  );
}

function urlError(raw: string): string | undefined {
  const result = parseAppBackendUrl(raw, { allowLocalDev });
  if (result.ok || result.reason === "empty") return undefined;
  if (result.reason === "has_path") return t("Use only the project address, without a path: https://<ref>.supabase.co");
  return t("Enter the project URL from Supabase → Project Settings → API: https://<ref>.supabase.co");
}

function anonKeyError(raw: string): string | undefined {
  if (!raw.trim() || isPublicAnonKey(raw)) return undefined;
  if (classifySupabaseKey(raw) === "secret") {
    return t("This is a SECRET key. Never paste it here: this value is published with the app. Use the anon / publishable key.");
  }
  return t("This doesn't look like a Supabase anon / publishable key.");
}

function publishedUrlError(raw: string): string | undefined {
  const result = parsePublishedAppUrl(raw, { allowLocalDev });
  if (result.ok || result.reason === "empty") return undefined;
  if (result.reason === "not_https") return t("Use an https address. The organizer's sign-in is never sent over plain http.");
  if (result.reason === "has_path" || result.reason === "has_credentials") return t("Use only the address, without a path: https://app.festival.com");
  return t("Enter the full address, e.g. https://app.festival.com");
}

/** The https origin of the site's canonical URL (SEO), or null when it has none. */
function canonicalOrigin(canonicalUrl: string | undefined): string | null {
  try {
    const parsed = parsePublishedAppUrl(new URL((canonicalUrl ?? "").trim()).origin, { allowLocalDev });
    return parsed.ok ? parsed.origin : null;
  } catch {
    return null;
  }
}

function AppBackendSettings({ page, updatePage }: { page: Page; updatePage: (updates: Partial<Page>) => void }) {
  const email = useAuthStore((state) => state.user?.email ?? null);
  const [setupSql, setSetupSql] = useState<string | null>(null);
  // Each input keeps its own draft and follows remote edits (another admin, undo) to the page value;
  // its own commits never rewrite what is being typed (see useDraftField).
  const { draft: urlDraft, setDraft: setUrlDraft, commit: commitUrl } = useDraftField(
    page.app_backend_url ?? "",
    (value) => { updatePage({ app_backend_url: value }); },
  );
  const { draft: keyDraft, setDraft: setKeyDraft, commit: commitKey } = useDraftField(
    page.app_backend_anon_key ?? "",
    (value) => { updatePage({ app_backend_anon_key: value }); },
  );
  const { draft: publishedDraft, setDraft: setPublishedDraft, commit: commitPublished } = useDraftField(
    page.app_published_url ?? "",
    (value) => { updatePage({ app_published_url: value }); },
  );
  const [pendingKeys, setPendingKeys] = useState<VapidKeyPair | null>(null);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);

  // The setup SQL is a lazy chunk, loaded when this group opens so the copy
  // itself stays synchronous (clipboard writes need the click's user activation).
  useEffect(() => {
    let active = true;
    void import("../../../../../supabase-app/setup.sql?raw")
      .then((mod) => { if (active) setSetupSql(mod.default); })
      .catch((err: unknown) => {
        // A deploy replaces content-hashed chunks, so a tab opened before it
        // 404s this import. Left unhandled it surfaced as an unhandled rejection
        // (Sentry WEBSITECREATOR-WWW-8). Recover with the app's one-shot reload;
        // any other failure leaves the (non-critical) copy-SQL text empty.
        if (isChunkLoadError(err)) reloadForFreshChunks();
      });
    return () => { active = false; };
  }, []);

  const siteOrigin = canonicalOrigin(page.canonical_url);
  /** Commit only a valid https origin (or clear it); anything else stays a draft. */
  const changePublished = (value: string) => {
    setPublishedDraft(value);
    const parsed = parsePublishedAppUrl(value, { allowLocalDev });
    if (parsed.ok) commitPublished(parsed.origin);
    else if (parsed.reason === "empty") commitPublished("");
  };

  const pushKey = page.app_push_public_key ?? "";
  const hasPushKeys = isVapidPublicKey(pushKey);

  const generate = async () => {
    try {
      setPendingKeys(await generateVapidKeyPair());
    } catch {
      toast.error(t("This browser couldn't generate push keys."));
    }
  };

  const steps = [
    t("Create a Supabase project for this festival."),
    t("Turn on anonymous sign-ins (Authentication → Sign In / Providers) and keep Email and Confirm email on for organizers."),
    t("Set up organizer sign-in emails: Social Dance Central's email (SMTP) and the code templates (see Organizer sign-in emails below)."),
    t("Copy the setup SQL and run it in the project's SQL editor."),
    t("Paste the project URL and the public (anon) key below."),
    t("Generate push keys. Copy the private key and the project's service key into the app's Railway variables."),
    t("Publish the site, enter its address under Published app, then check the setup."),
  ];

  return (
    <div className="space-y-3">
      <PanelNote>
        {t("The festival's own Supabase project stores attendees' push subscriptions, synced bookmarks, announcements and live scores. The editor keeps only public settings; secret keys go straight into the published app's Railway variables.")}
      </PanelNote>
      <a
        href={SUPABASE_DASHBOARD}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-xs font-semibold text-chrome-accent-ink hover:underline"
      >
        {t("Open the Supabase dashboard")}
        <ExternalLink className="h-3 w-3" aria-hidden />
      </a>
      <ol className={cn(panelNoteClass("strong"), "list-decimal space-y-1 pl-5")}>
        {steps.map((step) => <li key={step}>{step}</li>)}
      </ol>

      <PanelEyebrow>{t("Database")}</PanelEyebrow>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="w-full"
        disabled={!setupSql}
        onClick={() => { if (setupSql) copy(withFirstOrganizer(setupSql, email), t("Setup SQL copied")); }}
      >
        <Copy className="mr-2 h-4 w-4" aria-hidden />
        {t("Copy setup SQL")}
      </Button>
      <PanelNote>
        {email
          ? t("Creates the tables with row-level security and makes {{email}} the first organizer (organizers sign in with an email code to post announcements).", { email })
          : t("Creates the tables with row-level security. Edit the last line to add the first organizer's email.")}
      </PanelNote>

      <SignInEmailSetup appName={resolveAppIdentity(page).name} accounts={pluginSwitch(page, "accounts")} publishedUrl={page.app_published_url ?? ""} lang={page.default_language} />

      <PanelEyebrow>{t("Connection (public)")}</PanelEyebrow>
      <FieldRow label={t("Project URL")} help={t("Supabase → Project Settings → API.")} error={urlError(urlDraft)}>
        <Input
          value={urlDraft}
          placeholder="https://abcdefghijklmnopqrst.supabase.co"
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => {
            const value = e.target.value;
            setUrlDraft(value);
            const parsed = parseAppBackendUrl(value, { allowLocalDev });
            if (parsed.ok) commitUrl(parsed.origin);
            else if (parsed.reason === "empty") commitUrl("");
          }}
          onBlur={() => {
            const parsed = parseAppBackendUrl(urlDraft, { allowLocalDev });
            if (parsed.ok) setUrlDraft(parsed.origin);
          }}
        />
      </FieldRow>
      <FieldRow
        label={t("Public (anon) key")}
        help={t("The anon / publishable key. It is public and is published with the app.")}
        error={anonKeyError(keyDraft)}
      >
        <Input
          value={keyDraft}
          placeholder="sb_publishable_…"
          spellCheck={false}
          autoComplete="off"
          className="font-mono text-xs"
          onChange={(e) => {
            const value = e.target.value;
            setKeyDraft(value);
            // Never store a secret-shaped (or unrecognisable) key: it would be published.
            if (isPublicAnonKey(value)) commitKey(value.trim());
            else if (!value.trim()) commitKey("");
          }}
          onBlur={() => { if (isPublicAnonKey(keyDraft)) setKeyDraft(keyDraft.trim()); }}
        />
      </FieldRow>

      <PanelEyebrow>{t("Push keys")}</PanelEyebrow>
      {pendingKeys ? (
        <PanelCallout
          role="alert"
          lead={t("Copy the private key into the app's Railway variables now. It is shown only once and is never saved.")}
        >
          <FieldRow label="VAPID_PRIVATE_KEY">
            <Input readOnly value={pendingKeys.privateKey} className="font-mono text-xs" onFocus={(e) => { e.currentTarget.select(); }} />
          </FieldRow>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => { copy(`VAPID_PRIVATE_KEY=${pendingKeys.privateKey}`, t("Private key copied")); }}
            >
              <Copy className="mr-2 h-4 w-4" aria-hidden />
              {t("Copy for Railway")}
            </Button>
          </div>
          <PanelNote tone="strong">
            {t("The public key is saved on this page and published with the app, so Railway only needs the private key.")}
          </PanelNote>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                updatePage({ app_push_public_key: pendingKeys.publicKey });
                setPendingKeys(null);
                toast.success(t("Push public key saved. Publish the site after updating Railway."));
              }}
            >
              {t("I saved it in Railway: use these keys")}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => { setPendingKeys(null); }}>
              {t("Discard")}
            </Button>
          </div>
        </PanelCallout>
      ) : (
        <>
          <PanelNote tone="strong" className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 shrink-0 text-chrome-ink-3" aria-hidden />
            {hasPushKeys
              ? t("Public key {{prefix}}…", { prefix: pushKey.slice(0, 16) })
              : t("No push keys yet.")}
          </PanelNote>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="w-full"
            onClick={() => { if (hasPushKeys) setConfirmRegenerate(true); else void generate(); }}
          >
            {hasPushKeys ? t("Regenerate push keys") : t("Generate push keys")}
          </Button>
        </>
      )}
      <AlertDialog open={confirmRegenerate} onOpenChange={setConfirmRegenerate}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Regenerate push keys?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("Every phone that already allowed notifications stops receiving them until the new private key is in Railway, the site is published again and the attendee has opened the app once more. Nobody has to allow notifications again: the app subscribes again by itself.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => { void generate(); }}>{t("Regenerate")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <PanelEyebrow>{t("Railway variables (published app)")}</PanelEyebrow>
      <ul className={cn("space-y-1", panelNoteClass("strong"))}>
        <li><code className="font-mono">APP_SUPABASE_SERVICE_KEY</code> — {t("the project's service_role / secret key (secret)")}</li>
        <li><code className="font-mono">VAPID_PRIVATE_KEY</code> — {t("the push private key from above (secret)")}</li>
        <li><code className="font-mono">VAPID_SUBJECT</code> — {t("optional contact, e.g. mailto:team@festival.com")}</li>
      </ul>
      <details className={panelNoteClass("strong")} data-testid="service-key-howto">
        <summary className="cursor-pointer font-semibold text-chrome-ink">
          {t("How to get APP_SUPABASE_SERVICE_KEY")}
        </summary>
        <ol className="mt-1.5 list-decimal space-y-1 pl-4">
          <li>{t("Open the festival's project at supabase.com/dashboard.")}</li>
          <li>{t("Go to Project Settings → API Keys.")}</li>
          <li>{t("Under Secret keys, copy the default key (it starts with sb_secret_), or create a new one named after the app. Projects without that tab: open Legacy API keys and copy the service_role key.")}</li>
          <li>{t("In Railway, open the published app's service → Variables → New Variable. Name it APP_SUPABASE_SERVICE_KEY, paste the key without quotes or spaces, and save. Railway redeploys the app.")}</li>
          <li>{t("Press Check setup below. Service key should turn green.")}</li>
        </ol>
        <p className="mt-1.5">
          {t("Never paste this key into the editor or share it: it bypasses every access rule in the project. The anon / publishable key is the public one.")}
        </p>
      </details>

      <PanelEyebrow>{t("Published app")}</PanelEyebrow>
      <FieldRow
        label={t("Published app address")}
        help={t("Where this festival app is published: its Railway address or its own domain. Send now and Clean stale subscriptions (Notifications tab) send the organizer's sign-in only to this address.")}
        error={publishedUrlError(publishedDraft)}
      >
        <Input
          value={publishedDraft}
          placeholder="https://app.festival.com"
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => { changePublished(e.target.value); }}
          onBlur={() => {
            const parsed = parsePublishedAppUrl(publishedDraft, { allowLocalDev });
            if (parsed.ok) setPublishedDraft(parsed.origin);
          }}
        />
      </FieldRow>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={!siteOrigin || siteOrigin === page.app_published_url}
        title={siteOrigin ? undefined : t("The site has no https canonical URL (Settings → SEO).")}
        onClick={() => { if (siteOrigin) changePublished(siteOrigin); }}
      >
        {t("Use the site address")}
      </Button>
      {pluginSwitch(page, "wristbands") && <StaffAppAddress page={page} updatePage={updatePage} />}

      <PanelEyebrow>{t("Check setup")}</PanelEyebrow>
      <SetupCheck publishedUrl={page.app_published_url ?? ""} backend={appBackendFromPage(page)} accounts={pluginSwitch(page, "accounts")} />
    </div>
  );
}

// ── Staff app address ──────────────────────────────────────────────────────────

/**
 * The organizer screen's own address (`app_manage_url`). On the site's address, Android
 * treats /manage as part of the installed festival app ("already installed"); served alone
 * on a second address it installs as its own app. The exported server.js sends /manage there.
 */
function StaffAppAddress({ page, updatePage }: { page: Page; updatePage: (updates: Partial<Page>) => void }) {
  const { draft, setDraft, commit } = useDraftField(
    page.app_manage_url ?? "",
    (value) => { updatePage({ app_manage_url: value }); },
  );
  const published = parsePublishedAppUrl(page.app_published_url ?? "", { allowLocalDev });
  const parsed = parsePublishedAppUrl(draft, { allowLocalDev });
  const sameAsSite = parsed.ok && published.ok && parsed.origin === published.origin;
  const change = (value: string) => {
    setDraft(value);
    const next = parsePublishedAppUrl(value, { allowLocalDev });
    if (next.ok && !(published.ok && next.origin === published.origin)) commit(next.origin);
    else if (!next.ok && next.reason === "empty") commit("");
  };
  return (
    <FieldRow
      label={t("Staff app address")}
      help={t("Optional: a second address of this site where only the organizer screen opens, so phones install it as its own app next to the festival app. Add it to the site's Railway service first (Settings → Networking), then publish. The organizer screen on the site's address then goes there.")}
      error={sameAsSite ? t("Use a different address from the published app.") : publishedUrlError(draft)}
    >
      <Input
        value={draft}
        placeholder="https://staff.festival.com"
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => { change(e.target.value); }}
        onBlur={() => { if (parsed.ok && !sameAsSite) setDraft(parsed.origin); }}
      />
    </FieldRow>
  );
}

// ── Check setup ────────────────────────────────────────────────────────────────

type CheckStatus = "ok" | "fail" | "skip";
interface CheckItem { id: string; status: CheckStatus; code: string; message: string; detail?: string }
type CheckState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "done"; items: CheckItem[]; advisories: AuthAdvisoryId[] }
  | { status: "error"; message: string };

function isCheckItem(value: unknown): value is CheckItem {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.id === "string" && typeof v.code === "string" && typeof v.message === "string"
    && (v.status === "ok" || v.status === "fail" || v.status === "skip")
    && (v.detail === undefined || typeof v.detail === "string");
}

/** Translated label per checklist item (unknown ids keep the published app's id). */
function itemLabel(id: string): string {
  switch (id) {
    case "config": return t("Backend settings in the published app");
    case "service_key": return t("Service key (Railway)");
    case "anon_key": return t("Public key");
    case "anonymous_sign_ins": return t("Anonymous sign-ins");
    case "email_sign_in": return t("Email sign-in for organizers");
    case "email_confirm": return t("Confirm email");
    case "schema": return t("Database schema");
    case "rls": return t("Row-level security");
    case "push_keys": return t("Push keys");
    default: return id;
  }
}

/** Translated guidance per outcome; falls back to the app's English message. */
function itemMessage(item: CheckItem): string | null {
  if (item.status === "ok") {
    if (item.id === "config") return item.detail ?? null;
    if (item.id === "schema" && item.detail) return t("Version {{version}}", { version: item.detail });
    return null;
  }
  const detail = item.detail ?? "";
  switch (`${item.id}:${item.code}`) {
    case "config:not_configured": return t("Save the project URL and public key above (with app mode on), then publish again.");
    case "service_key:missing": return t("Set APP_SUPABASE_SERVICE_KEY in the app's Railway variables, then redeploy.");
    case "service_key:not_secret": return t("APP_SUPABASE_SERVICE_KEY holds a public key. Use the service_role / secret key.");
    case "anonymous_sign_ins:disabled": return t("Turn on anonymous sign-ins in Supabase → Authentication → Sign In / Providers.");
    case "anonymous_sign_ins:unknown": return t("Couldn't confirm. Check Supabase → Authentication → Sign In / Providers.");
    case "email_sign_in:disabled": return t("Turn on the Email provider so organizers can sign in with a code.");
    case "email_confirm:autoconfirm": return t("Turn on Confirm email in Supabase → Authentication → Sign In / Providers → Email. While it's off, anyone can register an organizer's email address.");
    case "email_confirm:unknown": return t("Couldn't confirm. Check Confirm email in Supabase → Authentication → Sign In / Providers → Email.");
    case "schema:no_access": return t("The app server may not read the app tables. Run the latest setup SQL (Copy setup SQL above) in the project's SQL editor.");
    case "schema:missing":
    case "rls:missing_tables":
    case "rls:missing_function": return t("Run the setup SQL in the project's SQL editor.");
    case "schema:outdated": return t("Run the latest setup SQL (the project is at version {{version}}).", { version: detail });
    case "schema:newer": return t("Publish the site again: the project is at a newer version ({{version}}).", { version: detail });
    case "rls:disabled": return t("Row-level security is off on: {{tables}}. Run the setup SQL again.", { tables: detail });
    case "push_keys:missing_public": return t("Generate push keys above, then publish again.");
    case "push_keys:missing_private": return t("Set VAPID_PRIVATE_KEY in the app's Railway variables, then redeploy.");
    case "push_keys:invalid_private": return t("VAPID_PRIVATE_KEY is not a valid push private key.");
    case "push_keys:mismatch": return t("VAPID_PRIVATE_KEY doesn't match this site's push public key. Use the pair from the same generation, then publish again.");
    case "push_keys:invalid_subject": return t("VAPID_SUBJECT must be a mailto: address or an https:// URL.");
  }
  switch (item.code) {
    case "rejected": return t("The project rejected this key.");
    case "timeout":
    case "network": return t("The project didn't answer.");
    case "redirect":
    case "http_error": return t("Unexpected answer from the project ({{detail}}).", { detail });
    case "skipped": return t("Waiting on an item above.");
    default: return item.message;
  }
}

/** Short title of an auth-settings advisory. */
function advisoryLabel(id: AuthAdvisoryId): string {
  switch (id) {
    case "signups_off": return t("New sign-ups are turned off");
    case "anonymous_ip_limit": return t("Venue wifi limit");
    case "email_abuse": return t("Sign-in email abuse");
    case "otp_strength": return t("Sign-in code length and expiry");
    case "secure_email_change": return t("Secure email change");
  }
}

/** Supabase's default code is 6 digits, valid for an hour, with no per-address lockout. */
function otpStrengthAdvice(): string {
  return t("Supabase's default sign-in code has 6 digits and stays valid for an hour. Before the festival, in Authentication → Sign In / Providers → Email, set Email OTP Length to 8 and Email OTP Expiration to 600–900 seconds (10–15 minutes).");
}

/** `accounts`: the Accounts plugin is on, so attendees sign up with their email too (no Before User Created hook). */
function advisoryMessage(id: AuthAdvisoryId, accounts: boolean): string {
  if (accounts && id === "signups_off") return t("Allow new users to sign up is off in Supabase. That refuses anonymous sign-ins and attendee accounts, so attendees could neither turn notifications on nor sign in. Turn it back on.");
  if (accounts && id === "email_abuse") return t("Anyone with the project's public key can ask it to email a sign-in code to any address, using up the email quota and sending mail under the festival's sender name. Attendees sign in by email too (Accounts plugin), so keep Authentication → Rate Limits → Rate limit for sending emails just above the sign-ins you expect per hour. Don't use the Before User Created hook: it would refuse attendees.");
  switch (id) {
    case "signups_off": return t("Allow new users to sign up is off in Supabase. That also refuses anonymous sign-ins, so attendees could not turn notifications on. Turn it back on and use the Before User Created hook in the setup guide instead.");
    case "anonymous_ip_limit": return t("Supabase allows about 30 anonymous sign-ins per hour from the same network by default. At a venue where everyone shares one wifi, notifications stop turning on after that. Raise Authentication → Rate Limits → Rate limit for anonymous users before the festival.");
    case "email_abuse": return t("Anyone with the project's public key can ask it to email a sign-in code to any address, using up the email quota and sending mail under the festival's sender name. Lower Authentication → Rate Limits → Rate limit for sending emails, and consider the Before User Created hook in supabase-app/README.md.");
    case "otp_strength": return otpStrengthAdvice();
    case "secure_email_change": return t("Keep Secure email change on (Authentication → Sign In / Providers → Email). With it off, an email change needs only the new address to confirm, so someone who signed up an address with a password before its owner could move that user to an address they control; with the Accounts plugin, that takes over the attendee's account, with its bookmarks and devices.");
  }
}

/** One copyable setting: the label above, the value in mono with a copy button (fits the narrow sidebar). */
function CopyValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="py-1">
      <div className="text-chrome-ink-3">{label}</div>
      <div className="flex items-center justify-between gap-1">
        <code className="min-w-0 break-words font-mono text-chrome-ink">{value}</code>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 w-6 shrink-0 p-0"
          aria-label={t("Copy {{label}}", { label })}
          onClick={() => { copy(value, t("{{label}} copied", { label })); }}
        >
          <Copy className="h-3.5 w-3.5" aria-hidden />
        </Button>
      </div>
    </div>
  );
}

/**
 * Organizers sign in to /manage with an emailed code. Supabase's built-in email
 * only reaches members of the Supabase organization (2 per hour) and its default
 * templates send a link, so every festival project needs Social Dance Central's
 * SMTP settings and the code template. The Resend key goes into Supabase only.
 */
function SignInEmailSetup({ appName, accounts, publishedUrl, lang }: { appName: string; accounts: boolean; publishedUrl: string; lang?: string }) {
  const template = signInCodeEmail(appName, { accounts, lang });
  const published = parsePublishedAppUrl(publishedUrl, { allowLocalDev });
  return (
    <>
      <PanelEyebrow>{t("Organizer sign-in emails")}</PanelEyebrow>
      <div className={cn("space-y-2", panelNoteClass("strong"))} data-testid="sign-in-email-setup">
        <p className="text-chrome-ink-3">
          {t("Organizers sign in with a code sent by email. Supabase's own email only reaches members of your Supabase team (2 per hour) and sends a link instead of a code, so set both of these in every festival project.")}
        </p>

        <p className="flex items-center gap-1.5 font-semibold text-chrome-ink">
          <Mail className="h-3.5 w-3.5" aria-hidden />
          {t("1. Send from Social Dance Central's email")}
        </p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            {t("In Resend, create an API key named after this festival, with Sending access for socialdancecentral.com. Copy it.")}{" "}
            <a href={RESEND_API_KEYS} target="_blank" rel="noopener noreferrer" className="font-semibold text-chrome-accent-ink hover:underline">
              {t("Open Resend API keys")}
            </a>
          </li>
          <li>{t("In Supabase, open Authentication → Emails → SMTP Settings, turn on Enable custom SMTP and fill in:")}</li>
        </ol>
        <div className="divide-y divide-chrome-line rounded-md border border-chrome-line px-2">
          <CopyValue label={t("Sender email")} value={SIGN_IN_EMAIL_SMTP.senderEmail} />
          <CopyValue label={t("Sender name")} value={signInSenderName(appName)} />
          <CopyValue label={t("Host")} value={SIGN_IN_EMAIL_SMTP.host} />
          <CopyValue label={t("Port")} value={SIGN_IN_EMAIL_SMTP.port} />
          <CopyValue label={t("Username")} value={SIGN_IN_EMAIL_SMTP.username} />
          <div className="py-1">
            <div className="text-chrome-ink-3">{t("Password")}</div>
            <div className="text-chrome-ink">{t("the Resend API key from step 1 (paste it in Supabase only, never here)")}</div>
          </div>
        </div>
        <p className="text-chrome-ink-3">
          {t("Save. Supabase then allows 30 emails per hour; raise it under Authentication → Rate Limits if many organizers sign in at once.")}
        </p>

        <p className="flex items-center gap-1.5 font-semibold text-chrome-ink">
          <Mail className="h-3.5 w-3.5" aria-hidden />
          {t("2. Send a code, not a link (two templates)")}
        </p>
        <p className="text-chrome-ink-3">
          {t("Supabase uses a different template the first time an email signs in and every time after that. Update both, or organizers get a code once and a link from then on.")}
        </p>
        <ol className="list-decimal space-y-1 pl-5" data-testid="template-steps">
          <li>{t("In Supabase, open Authentication → Emails → Templates.")}</li>
          <li>{t("Confirm signup: paste the subject and the body below, and save. Used the first time each organizer signs in.")}</li>
          <li>{t("Magic Link: paste the same subject and body, and save. Used for every sign-in after the first.")}</li>
        </ol>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" size="sm" className="flex-1" onClick={() => { copy(template.subject, t("Subject copied")); }}>
            <Copy className="mr-2 h-4 w-4" aria-hidden />
            {t("Copy subject")}
          </Button>
          <Button type="button" variant="secondary" size="sm" className="flex-1" onClick={() => { copy(template.body, t("Email body copied")); }}>
            <Copy className="mr-2 h-4 w-4" aria-hidden />
            {t("Copy email body")}
          </Button>
        </div>
        <p className="text-chrome-ink-3">
          {accounts
            ? t("The body shows the code ({{token}}) in large type and a Sign in link for attendees (Accounts plugin). Organizers keep using the code.", { token: "{{ .Token }}" })
            : t("The body shows the code ({{token}}) in large type.", { token: "{{ .Token }}" })}
        </p>
        <p className="text-chrome-ink-3" data-testid="otp-strength-advice">{otpStrengthAdvice()}</p>
        {accounts && (
          <div className="space-y-2" data-testid="attendee-sign-in-setup">
            <p className="flex items-center gap-1.5 font-semibold text-chrome-ink">
              <Mail className="h-3.5 w-3.5" aria-hidden />
              {t("3. Attendee sign-in (Accounts plugin)")}
            </p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>{t("In Supabase, open Authentication → URL Configuration and set Site URL to the published app's address. The sign-in link opens it.")}</li>
              <li>{t("Under Redirect URLs, add the same address followed by /**.")}</li>
            </ol>
            {published.ok ? (
              <div className="divide-y divide-chrome-line rounded-md border border-chrome-line px-2">
                <CopyValue label={t("Site URL")} value={published.origin} />
                <CopyValue label={t("Redirect URL")} value={`${published.origin}/**`} />
              </div>
            ) : (
              <p className="text-chrome-ink-3">{t("Enter the published app address below to get both values.")}</p>
            )}
            <p className="text-chrome-ink-3">
              {t("Every attendee who signs in gets one email. Raise Authentication → Rate Limits → Rate limit for sending emails before the festival: once the hourly limit is reached, nobody gets a code until the hour is over.")}
            </p>
            <p className="text-chrome-ink-3">
              {t("Re-copy the email body above after switching Accounts on: it adds the sign-in link.")}
            </p>
          </div>
        )}
        <div className="rounded-chrome border border-chrome-line p-2" data-testid="template-troubleshooting">
          <p className="font-semibold text-chrome-ink">{t("Got a link instead of a code?")}</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            <li>{t("\"Confirm your email address\": the Confirm signup template still has the default text.")}</li>
            <li>{t("\"Your sign-in link\" or \"Magic Link\": the Magic Link template still has the default text.")}</li>
          </ul>
          <p className="mt-1">{t("Paste the body into that template, save, wait a minute and request a new code. Ignore the link.")}</p>
        </div>
      </div>
    </>
  );
}

/** Asks the app at the published app address (above) to check its own setup. */
function SetupCheck({ publishedUrl, backend, accounts }: { publishedUrl: string; backend: { url: string; anonKey: string } | null; accounts: boolean }) {
  const [state, setState] = useState<CheckState>({ status: "idle" });
  const parsed = parsePublishedAppUrl(publishedUrl, { allowLocalDev });
  const origin = parsed.ok ? parsed.origin : null;

  const run = async () => {
    if (!origin) return;
    setState({ status: "checking" });
    // Guidance read from the project's public auth settings, in parallel with the app's own check.
    const advisoriesPending = backend ? fetchAuthAdvisories(backend) : Promise.resolve([]);
    try {
      const res = await fetch(`${origin}/api/v1/app-backend/health`, {
        cache: "no-store",
        credentials: "omit",
        signal: AbortSignal.timeout(APP_BACKEND_HEALTH_TIMEOUT_MS),
      });
      if (res.status === 429) { setState({ status: "error", message: t("Too many checks. Try again in a few minutes.") }); return; }
      const body = (await res.json().catch(() => null)) as { items?: unknown } | null;
      const items = Array.isArray(body?.items) ? body.items.filter(isCheckItem) : [];
      if (!res.ok || items.length === 0) {
        setState({ status: "error", message: t("This published site doesn't have the check yet. Publish it again, then retry.") });
        return;
      }
      setState({ status: "done", items, advisories: await advisoriesPending });
    } catch {
      setState({ status: "error", message: t("Couldn't reach the published site. Is it published at this address?") });
    }
  };

  return (
    <div className="space-y-2">
      <PanelNote>
        {origin
          ? t("The app at {{origin}} checks its own setup.", { origin })
          : t("Set the published app address above to check the setup.")}
      </PanelNote>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="w-full"
        disabled={!origin || state.status === "checking"}
        onClick={() => { void run(); }}
      >
        {state.status === "checking" && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
        {t("Check setup")}
      </Button>
      {state.status === "error" && <PanelNote tone="danger" role="alert">{state.message}</PanelNote>}
      {state.status === "done" && (
        <ul className="space-y-1.5" aria-label={t("Setup checklist")}>
          {state.items.map((item) => {
            const message = itemMessage(item);
            const Icon = item.status === "ok" ? CheckCircle2 : item.status === "fail" ? XCircle : CircleDashed;
            const tone = item.status === "ok" ? "text-chrome-confirm" : item.status === "fail" ? "text-chrome-danger" : "text-chrome-ink-3";
            return (
              <li key={item.id} className="flex items-start gap-2 text-xs">
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${tone}`} aria-label={item.status === "ok" ? t("Passed") : item.status === "fail" ? t("Failed") : t("Skipped")} />
                <span>
                  <span className="font-semibold text-chrome-ink">{itemLabel(item.id)}</span>
                  {message && <span className="block break-words text-chrome-ink-3">{message}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {state.status === "done" && state.advisories.length > 0 && (
        <div className="space-y-1.5" data-testid="auth-advisories">
          <p className="text-xs font-semibold text-chrome-ink">{t("Before the festival")}</p>
          <ul className="space-y-1.5" aria-label={t("Advice for the project's sign-in settings")}>
            {state.advisories.map((id) => (
              <li key={id} className="flex items-start gap-2 text-xs">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-chrome-warn" aria-label={t("Advice")} />
                <span>
                  <span className="font-semibold text-chrome-ink">{advisoryLabel(id)}</span>
                  <span className="block break-words text-chrome-ink-3">{advisoryMessage(id, accounts)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
