/**
 * @file NotificationsPanel.tsx
 * @description The app-mode "Notifications" tab (next to Schedule): the
 * Notifications plugin and the QR code wristbands plugin, and — with wristbands
 * on — everything needed to send wristbands to the printer: sign in to the
 * festival's own Supabase project (emailed code, organizers only), the address
 * printed in every QR code (`app_wristband_url`), and the code lists: generate a
 * batch (stored in the project's `wristband_codes`, unique across batches),
 * download it as CSV, open a print sheet of QR codes (save as PDF), or delete it
 * before printing.
 *
 * With the Notifications plugin on (and push keys generated), the same sign-in
 * unlocks the announcement composer (Announcements.tsx): subscribers, a new
 * announcement sent now or scheduled, and the history with delivery counts.
 *
 * The plugin switches write the same admin-only fields as Admin → Plugins (the
 * collab server reverts them for non-admins), so they are read-only here for
 * page editors, and locked until the app backend is valid. Codes are written
 * with the organizer's own session in the festival project; the editor's
 * server is never involved.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Bell, Clock, Download, KeyRound, Link2, LogOut, Printer, QrCode, Send, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { PanelList } from "@/components/editor/shared/PanelList";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { useAuthStore } from "@/store/auth-store";
import { appPlugin, resolveAppPlugins, type AppPluginId } from "@/lib/public/app-plugins";
import {
  MAX_CODES_PER_BATCH,
  OrganizerApiError,
  createOrganizerApi,
  type OrganizerApi,
  type OrganizerSession,
  type WristbandCode,
} from "@/lib/public/organizer-api";
import { batchFileName, buildCodesCsv, buildPrintSheetHtml, parsePrintBaseUrl } from "@/lib/public/wristband-print";
import { resolveAppBackendConfig } from "@shared/app-backend";
import { isPushPublicKey } from "@/lib/public/app-config";
import { Compose, History, Subscribers, forgetLegacyTrustedOrigins, resolveSendTarget, subscribersSummary, useAnnouncements } from "./Announcements";
import type { Page } from "@/types";

const allowLocalDev = import.meta.env.DEV;

export interface NotificationsPanelProps {
  page: Page;
  updatePage: (updates: Partial<Page>) => void;
  /** Test seam: a client for the page's festival project is the default. */
  api?: OrganizerApi | null;
}

function describeError(error: unknown, fallback: string): string {
  return error instanceof OrganizerApiError || error instanceof Error ? error.message || fallback : fallback;
}

function download(name: string, type: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => { URL.revokeObjectURL(url); }, 10_000);
}

export function NotificationsPanel({ page, updatePage, api: apiProp }: NotificationsPanelProps) {
  const { t } = useTranslation("editor");
  const isAdmin = useAuthStore((state) => state.isAdmin);
  // Memoized on the primitive settings, not on `page`: the page object changes on every
  // edit (the wristband address saves while typing), and a new backend object would
  // create a new organizer client and refetch announcements and push stats.
  const { app_backend_url: backendUrl, app_backend_anon_key: backendAnonKey, app_push_public_key: pushPublicKey } = page;
  const backend = useMemo(
    () => resolveAppBackendConfig({ app_backend_url: backendUrl, app_backend_anon_key: backendAnonKey, app_push_public_key: pushPublicKey }, { allowLocalDev }),
    [backendUrl, backendAnonKey, pushPublicKey],
  );
  const api = useMemo(
    () => (apiProp !== undefined ? apiProp : backend ? createOrganizerApi({ url: backend.url, anonKey: backend.anonKey }) : null),
    [apiProp, backend],
  );
  const hasPushKey = isPushPublicKey(page.app_push_public_key);
  // The plugin contract (server/shared/app-plugins.ts): the header switches show
  // `switch`; the groups below unlock on `ready` (app mode + switch + needs met).
  const plugins = resolveAppPlugins(page, { backendOk: backend !== null, pushKeyOk: hasPushKey });
  const wristbandsOn = plugins.wristbands.ready;
  // Plugin live with its backend; the push key is checked on its own below, to say what is missing.
  const notificationsOn = plugins.notifications.enabled && backend !== null;
  const session = useOptionalOrganizerSession(api);
  // The composer needs the plugin ready (backend + published push keys) and a signed-in organizer.
  const announcementsReady = plugins.notifications.ready && api !== null && session !== null;
  // "Send now" / "Clean" send the organizer's token only to the admin-set published
  // app address (Admin → App backend), never to the editable canonical URL.
  const sendTarget = resolveSendTarget(page.app_published_url);
  useEffect(() => { forgetLegacyTrustedOrigins(); }, []);
  const announcements = useAnnouncements(announcementsReady ? api : null);
  const [when, setWhen] = useState<"now" | "later">("now");

  /** Header switch for a plugin group: admin-only, locked until the app backend is valid. */
  const pluginToggle = (id: AppPluginId, label: string) => ({
    checked: plugins[id].switch,
    onChange: (checked: boolean) => { updatePage({ [appPlugin(id).field]: checked }); },
    label,
    // A plugin that is already on can always be switched off, even when the backend
    // settings later became invalid; only switching ON needs a valid backend.
    disabled: (!backend && !plugins[id].switch) || !isAdmin,
  });
  const lockNote = !backend
    ? t("Set up the app backend first (Admin → App backend).")
    : !isAdmin
      ? t("Only Social Dance Central admins can switch this.")
      : null;

  return (
    <PanelList scope="notifications">
      <PanelGroup
        id="notifications"
        title={t("Notifications")}
        icon={Bell}
        summary={plugins.notifications.switch ? t("On") : t("Off")}
        toggle={pluginToggle("notifications", t("Notifications"))}
      >
        <p className="text-[11px] text-chrome-ink-2">
          {t("Announcements inbox, push notifications and reminders 10 minutes before bookmarked sessions.")}
        </p>
        {lockNote && <p className="mt-1.5 text-[11px] text-chrome-ink-3">{lockNote}</p>}
        {notificationsOn && !page.app_timezone && (
          <p className="mt-1.5 text-[11px] text-chrome-ink-3">{t("Session reminders are off until the festival time zone is set (Settings → Time zone).")}</p>
        )}
        {notificationsOn && !hasPushKey && (
          <p className="mt-1.5 text-[11px] text-chrome-ink-3">{t("Generate push keys in Admin → App backend, then publish, to send announcements.")}</p>
        )}
        {notificationsOn && hasPushKey && !session && (
          <p className="mt-1.5 text-[11px] text-chrome-ink-3">{t("Sign in to the festival project below to write announcements.")}</p>
        )}
      </PanelGroup>

      <PanelGroup
        id="wristbands"
        title={t("QR code wristbands")}
        icon={QrCode}
        summary={wristbandsOn ? t("On") : t("Off")}
        toggle={pluginToggle("wristbands", t("QR code wristbands"))}
      >
        <p className="text-[11px] text-chrome-ink-2">
          {t("Organizers scan wristbands at /manage in the app; the same QR code opens the attendee's public profile.")}
        </p>
        {lockNote && <p className="mt-1.5 text-[11px] text-chrome-ink-3">{lockNote}</p>}
      </PanelGroup>

      {/* Direct children: PanelList only registers groups it can see. */}
      {(wristbandsOn || (notificationsOn && hasPushKey)) && api && (
        <PanelGroup id="festival-sign-in" title={t("Festival sign-in")} icon={KeyRound} summary={api.session ? t("Signed in") : t("Signed out")}>
          <FestivalSignIn api={api} />
        </PanelGroup>
      )}
      {announcementsReady && (
        <PanelGroup id="subscribers" title={t("Subscribers")} icon={Users} summary={subscribersSummary(announcements.stats, t)}>
          <Subscribers api={api} state={announcements} target={sendTarget} />
        </PanelGroup>
      )}
      {announcementsReady && (
        <PanelGroup id="new-announcement" title={t("New announcement")} icon={Send} summary={when === "now" ? t("Send now") : t("Scheduled")}>
          <Compose api={api} state={announcements} target={sendTarget} when={when} onWhenChange={setWhen} />
        </PanelGroup>
      )}
      {announcementsReady && (
        <PanelGroup id="history" title={t("History")} icon={Clock} summary={announcements.history ? t("{{count}} announcements", { count: announcements.history.length }) : "—"}>
          <History api={api} state={announcements} />
        </PanelGroup>
      )}
      {wristbandsOn && api && (
        <PanelGroup id="wristband-address" title={t("Wristband address")} icon={Link2} summary={page.app_wristband_url ? page.app_wristband_url.replace(/^https:\/\//, "") : t("Not set")}>
          <WristbandAddress page={page} updatePage={updatePage} />
        </PanelGroup>
      )}
      {wristbandsOn && api && (
        <PanelGroup id="code-lists" title={t("Code lists")} icon={Printer} summary={t("For the printer")}>
          <CodeLists api={api} page={page} />
        </PanelGroup>
      )}
    </PanelList>
  );
}

/** Email → code sign-in to the festival project (organizers listed in app_organizers). */
function FestivalSignIn({ api }: { api: OrganizerApi }) {
  const { t } = useTranslation("editor");
  const editorEmail = useAuthStore((state) => state.user?.email ?? "");
  const session = useOrganizerSession(api);
  const [email, setEmail] = useState(editorEmail);
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  if (session) {
    return (
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="min-w-0 truncate text-chrome-ink-2">{t("Signed in as {{email}}", { email: session.email })}</span>
        <Button type="button" variant="ghost" size="sm" onClick={() => { void api.signOut(); }}>
          <LogOut className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          {t("Sign out")}
        </Button>
      </div>
    );
  }

  const run = async (action: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    setError(undefined);
    try {
      await action();
      after?.();
    } catch (err) {
      setError(describeError(err, t("Something went wrong.")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <p className="text-[11px] text-chrome-ink-3">
        {t("Code lists and announcements live in the festival's own project. Sign in with an organizer email: we email you a one-time code.")}
      </p>
      {step === "email" ? (
        <FieldRow label={t("Organizer email")} error={error}>
          <Input type="email" value={email} onChange={(e) => { setEmail(e.target.value); }} autoComplete="email" />
        </FieldRow>
      ) : (
        <FieldRow
          label={t("Code from the email")}
          help={t("Sent to {{email}}. Got a link instead of a code? Update Supabase's Magic Link and Confirm signup templates (Admin → App backend → Organizer sign-in emails).", { email: email.trim().toLowerCase() })}
          error={error}
        >
          <Input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => { setCode(e.target.value); }} />
        </FieldRow>
      )}
      <div className="flex gap-2">
        {step === "email" ? (
          <Button type="button" size="sm" disabled={busy || !email.trim()} onClick={() => { void run(() => api.requestCode(email), () => { setStep("code"); }); }}>
            {t("Send code")}
          </Button>
        ) : (
          <>
            <Button type="button" size="sm" disabled={busy || !code.trim()} onClick={() => { void run(() => api.verifyCode(email, code)); }}>
              {t("Sign in")}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => { setStep("email"); setCode(""); setError(undefined); }}>
              {t("Change email")}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/** Like useOrganizerSession, for a client that may not exist yet (no backend). */
function useOptionalOrganizerSession(api: OrganizerApi | null): OrganizerSession | null {
  const [session, setSession] = useState<OrganizerSession | null>(api?.session ?? null);
  useEffect(() => {
    if (!api) {
      setSession(null);
      return;
    }
    setSession(api.session);
    return api.onSession(setSession);
  }, [api]);
  return session;
}

function useOrganizerSession(api: OrganizerApi): OrganizerSession | null {
  const [session, setSession] = useState<OrganizerSession | null>(api.session);
  useEffect(() => {
    setSession(api.session);
    return api.onSession(setSession);
  }, [api]);
  return session;
}

/**
 * The https address printed in every QR code, saved on the page as soon as the
 * field holds a valid address. Saving must not wait for blur: on macOS, Firefox
 * and Safari don't move focus when a button is clicked, so opening another
 * group (which unmounts this field) never fired blur and the address was lost.
 */
function WristbandAddress({ page, updatePage }: { page: Page; updatePage: (updates: Partial<Page>) => void }) {
  const { t } = useTranslation("editor");
  const saved = page.app_wristband_url ?? "";
  const [draft, setDraft] = useState(saved);
  // The value this field last wrote. A page value that differs came from
  // elsewhere (another editor, undo) and replaces the draft; our own writes don't,
  // so normalisation ("social.x" → "https://social.x") never rewrites what is being typed.
  const lastWritten = useRef(saved);
  useEffect(() => {
    if (saved !== lastWritten.current) {
      lastWritten.current = saved;
      setDraft(saved);
    }
  }, [saved]);
  const parsed = parsePrintBaseUrl(draft);
  const error = !parsed.ok && parsed.reason !== "empty"
    ? parsed.reason === "not_https"
      ? t("Use an https address.")
      : parsed.reason === "has_path"
        ? t("Use only the address, without a path: https://social.example.com")
        : t("This isn't a valid address.")
    : undefined;

  const save = (value: string) => {
    const result = parsePrintBaseUrl(value);
    const next = !value.trim() ? "" : result.ok ? result.origin : null;
    if (next === null || next === saved) return;
    lastWritten.current = next;
    updatePage({ app_wristband_url: next || undefined });
  };

  const change = (value: string) => {
    setDraft(value);
    save(value);
  };

  /** Show the stored form once the user is done (Enter / leaving the field). */
  const tidy = () => {
    if (parsed.ok && draft !== parsed.origin) setDraft(parsed.origin);
  };

  return (
    <div className="space-y-2">
      <FieldRow
        label={t("Address in the QR code")}
        help={t("Printed on every wristband: phones open https://<address>/<code>. Use the app's final domain; printed codes can't be changed.")}
        error={error}
      >
        <Input
          value={draft}
          placeholder="https://social.example.com"
          onChange={(e) => { change(e.target.value); }}
          onBlur={tidy}
          onKeyDown={(e) => { if (e.key === "Enter") tidy(); }}
        />
      </FieldRow>
      {parsed.ok && parsed.temporary && (
        <p role="alert" className="rounded-chrome border border-chrome-warn bg-chrome-warn-bg p-2 text-[11px] text-chrome-ink">
          {t("This is a temporary hosting address. Connect the app's own domain (for example social.yourfestival.com) before printing, or every wristband will depend on it.")}
        </p>
      )}
    </div>
  );
}

interface Batch {
  name: string;
  codes: WristbandCode[];
  attached: number;
}

/** Generate batches and hand them to the printer. */
function CodeLists({ api, page }: { api: OrganizerApi; page: Page }) {
  const { t } = useTranslation("editor");
  const session = useOrganizerSession(api);
  const [codes, setCodes] = useState<WristbandCode[] | null>(null);
  const [attachedIds, setAttachedIds] = useState<ReadonlySet<string>>(new Set());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [batchName, setBatchName] = useState("");
  const [count, setCount] = useState("100");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Batch | null>(null);
  const address = parsePrintBaseUrl(page.app_wristband_url ?? "");

  const reload = useCallback(async () => {
    setLoadError(null);
    try {
      const [list, attendees] = await Promise.all([api.listCodes(), api.listAttendees()]);
      setCodes(list);
      setAttachedIds(new Set(attendees.map((a) => a.wristband_id).filter((id): id is string => !!id)));
    } catch (err) {
      setLoadError(describeError(err, t("Couldn't load the code lists.")));
    }
  }, [api, t]);

  useEffect(() => {
    if (session) void reload();
    else setCodes(null);
  }, [session, reload]);

  const batches = useMemo<Batch[]>(() => {
    const byName = new Map<string, WristbandCode[]>();
    for (const code of codes ?? []) {
      const list = byName.get(code.batch) ?? [];
      list.push(code);
      byName.set(code.batch, list);
    }
    return [...byName.entries()].map(([name, list]) => ({ name, codes: list, attached: list.filter((c) => attachedIds.has(c.id)).length })).reverse();
  }, [codes, attachedIds]);

  if (!session) {
    return <p className="text-[11px] text-chrome-ink-3">{t("Sign in to the festival project above to generate and download code lists.")}</p>;
  }

  const suggestedName = t("Batch {{n}}", { n: batches.length + 1 });
  const howMany = Number(count);
  const countError = count.trim() && (!Number.isInteger(howMany) || howMany < 1 || howMany > MAX_CODES_PER_BATCH)
    ? t("Choose between 1 and {{max}} codes.", { max: MAX_CODES_PER_BATCH })
    : undefined;

  const generate = async () => {
    if (!address.ok) return;
    setBusy(true);
    try {
      const created = await api.createCodes(batchName.trim() || suggestedName, address.origin, howMany);
      toast.success(t("{{count}} codes generated", { count: created.length }));
      setBatchName("");
      await reload();
    } catch (err) {
      toast.error(describeError(err, t("Couldn't generate the codes.")));
    } finally {
      setBusy(false);
    }
  };

  const printSheet = async (batch: Batch) => {
    // Open the tab inside the click (popup blockers), fill it once the QR codes are drawn.
    const tab = window.open("", "_blank");
    try {
      const html = await buildPrintSheetHtml(batch.codes, { title: `${page.app_name || page.title || ""} · ${batch.name}`.replace(/^ · /, "") });
      if (tab) tab.location.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
      else download(batchFileName(batch.name, "html"), "text/html", html);
    } catch (err) {
      tab?.close();
      toast.error(describeError(err, t("Couldn't build the print sheet.")));
    }
  };

  const remove = async (batch: Batch) => {
    try {
      await api.deleteBatch(batch.name);
      toast.success(t("Batch deleted"));
      await reload();
    } catch (err) {
      toast.error(describeError(err, t("Couldn't delete the batch.")));
    }
  };

  return (
    <div className="space-y-3">
      {address.ok ? (
        <p className="text-[11px] text-chrome-ink-3" data-testid="codes-point-to">
          {t("New codes point to {{address}}/<code>.", { address: address.origin })}
        </p>
      ) : (
        <p className="text-[11px] text-chrome-ink-3">{t("Set the address in the QR code above before generating codes.")}</p>
      )}
      <div className="space-y-2">
        <FieldRow label={t("Batch name")} help={t("For example the wristband order or the ticket type.")}>
          <Input value={batchName} placeholder={suggestedName} maxLength={80} onChange={(e) => { setBatchName(e.target.value); }} />
        </FieldRow>
        <FieldRow label={t("Number of codes")} error={countError}>
          <Input type="number" inputMode="numeric" min={1} max={MAX_CODES_PER_BATCH} value={count} onChange={(e) => { setCount(e.target.value); }} />
        </FieldRow>
        <Button type="button" size="sm" className="w-full" disabled={busy || !address.ok || !!countError || !count.trim()} onClick={() => { void generate(); }}>
          <QrCode className="mr-2 h-4 w-4" aria-hidden />
          {busy ? t("Generating…") : t("Generate codes")}
        </Button>
      </div>

      {loadError && <p role="alert" className="text-[11px] text-chrome-danger">{loadError}</p>}
      {codes && batches.length === 0 && <p className="text-[11px] text-chrome-ink-3">{t("No code lists yet.")}</p>}
      <ul className="space-y-2" aria-label={t("Code lists")}>
        {batches.map((batch) => (
          <li key={batch.name} className="rounded-chrome border border-chrome-line p-2" data-testid="code-batch">
            <div className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate text-[12.5px] font-semibold text-chrome-ink">{batch.name}</span>
              <span className="shrink-0 text-[11px] text-chrome-ink-3">
                {t("{{count}} codes · {{attached}} attached", { count: batch.codes.length, attached: batch.attached })}
              </span>
            </div>
            <p className="truncate text-[11px] text-chrome-ink-3">{batch.codes[0]?.base_url.replace(/^https:\/\//, "")}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <Button type="button" variant="secondary" size="sm" onClick={() => { download(batchFileName(batch.name, "csv"), "text/csv", buildCodesCsv(batch.codes)); }}>
                <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                {t("CSV")}
              </Button>
              <Button type="button" variant="secondary" size="sm" onClick={() => { void printSheet(batch); }}>
                <Printer className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                {t("Print sheet")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={batch.attached > 0}
                title={batch.attached > 0 ? t("Some of these wristbands are already attached to attendees.") : undefined}
                onClick={() => { setConfirmDelete(batch); }}
                aria-label={t("Delete {{name}}", { name: batch.name })}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-chrome-ink-3">
        {t("Send the CSV to printers that create the QR codes themselves (print the qr_text column as the QR, the code under it). Send the print sheet, saved as PDF, to printers that want the artwork.")}
      </p>

      <AlertDialog open={confirmDelete !== null} onOpenChange={(open) => { if (!open) setConfirmDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Delete {{name}}?", { name: confirmDelete?.name ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("Its {{count}} codes stop being recognised as yours. Only do this if the batch was never printed.", { count: confirmDelete?.codes.length ?? 0 })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (confirmDelete) void remove(confirmDelete); setConfirmDelete(null); }}>
              {t("Delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
