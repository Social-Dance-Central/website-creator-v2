/**
 * @file NotificationsPanel.tsx
 * @description The app-mode "Notifications" tab (next to Schedule): the
 * Notifications plugin and the QR code wristbands plugin, two groups, each holding
 * its own options as PanelDivisions:
 * - Notifications: the "Database login" to the festival's own Supabase project
 *   (emailed code, organizers only; it says which features need it) and, with push
 *   keys generated, the announcement composer (Announcements.tsx): subscribers, a
 *   new announcement sent now or scheduled, and the history with delivery counts.
 * - QR code wristbands: the address printed in every QR code (`app_wristband_url`)
 *   and the code lists: generate a batch (stored in the project's `wristband_codes`,
 *   unique across batches), download it as CSV, open a print sheet of QR codes
 *   (save as PDF), or delete it before printing. The ticket list (TicketImport.tsx):
 *   import a ticketing platform's export as the people the entrance finds and app
 *   accounts link to. They use the same login. When the
 *   Notifications switch is off (a wristbands-only festival), its group's body is
 *   disabled, so the login moves to the top of this group instead.
 *
 * The plugin switches write the same admin-only fields as Admin → Plugins (the
 * collab server reverts them for non-admins), so they are read-only here for
 * page editors, and locked until the app backend is valid. Codes are written
 * with the organizer's own session in the festival project; the editor's
 * server is never involved.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useDraftField } from "@/hooks/editor/use-draft-field";
import { useTranslation } from "react-i18next";
import { Bell, Download, Printer, QrCode, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PanelList } from "@/components/editor/shared/PanelList";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { PanelDivision } from "@/components/editor/shared/PanelDivision";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { useAuthStore } from "@/store/auth-store";
import { appPlugin, resolveAppPlugins, type AppPluginId } from "@shared/app-plugins";
import { scheduleFromSections } from "@/lib/public/schedule";
import {
  MAX_CODES_PER_BATCH,
  type OrganizerApi,
  type WristbandCode,
} from "@/lib/public/organizer-api";
import { batchFileName, buildCodesCsv, buildPrintSheetHtml, parsePrintBaseUrl } from "@/lib/editor/wristband-print";
import { isVapidPublicKey } from "@shared/app-backend";
import { resolveAppIdentity } from "@shared/app-identity";
import { pluginSwitchState } from "../advanced/plugins-group";
import { useFestivalOrganizer, useOrganizerSessionOf } from "@/hooks/editor/use-festival-organizer";
import { FestivalSignIn } from "./FestivalSignIn";
import { TicketImport } from "./TicketImport";
import { Compose, History, describeError, Subscribers, forgetLegacyTrustedOrigins, resolveSendTarget, subscribersSummary, useAnnouncements } from "./Announcements";
import type { Page } from "@/types";
import { APP_ADDRESS_MAX } from "@/schemas/page";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { PanelCallout } from "@/components/editor/shared/PanelCallout";
import { ConfirmDialog } from "@/components/editor/shared/ConfirmDialog";

export interface NotificationsPanelProps {
  page: Page;
  updatePage: (updates: Partial<Page>) => void;
  /** Test seam: a client for the page's festival project is the default. */
  api?: OrganizerApi | null;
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
  // One validator, one organizer client per backend for the editor session (shared with the
  // Schedule tab's "Publish scores"), memoized on the primitive settings, not on `page`.
  const { backend, api, session } = useFestivalOrganizer(page, apiProp);
  const hasPushKey = isVapidPublicKey(page.app_push_public_key);
  // The plugin contract (server/shared/app-plugins.ts): the header switches show
  // `switch`; the groups below unlock on `ready` (app mode + switch + needs met).
  const plugins = resolveAppPlugins(page, { backendOk: backend !== null, pushKeyOk: hasPushKey });
  const wristbandsOn = plugins.wristbands.ready;
  // Plugin live with its backend; the push key is checked on its own below, to say what is missing.
  const notificationsOn = plugins.notifications.enabled && backend !== null;
  // The composer needs the plugin ready (backend + published push keys) and a signed-in organizer.
  const announcementsReady = plugins.notifications.ready && api !== null && session !== null;
  // "Send now" / "Clean" send the organizer's token only to the admin-set published
  // app address (Admin → App backend), never to the editable canonical URL.
  const sendTarget = resolveSendTarget(page.app_published_url);
  useEffect(() => { forgetLegacyTrustedOrigins(); }, []);
  const announcements = useAnnouncements(announcementsReady ? api : null);
  // Teams & scores on: its houses for house announcements (name, colour), in the site's language.
  const teamsReady = plugins.teams.ready;
  const teams = useMemo(
    () => (teamsReady ? scheduleFromSections(page.sections, { teams: true, mySchedule: false, language: page.default_language ?? undefined }).teams : []),
    [teamsReady, page.sections, page.default_language],
  );
  const [when, setWhen] = useState<"now" | "later">("now");

  /** Header switch for a plugin group: admin-only, locked until the app backend is valid. */
  const pluginToggle = (id: AppPluginId, label: string) => ({
    checked: plugins[id].switch,
    onChange: (checked: boolean) => { updatePage({ [appPlugin(id).field]: checked }); },
    label,
    // The shared lock rule (a plugin already on can always be switched off); admin-only on top.
    disabled: pluginSwitchState(id, { backendOk: backend !== null, switchedOn: plugins[id].switch }).disabled || !isAdmin,
  });
  const lockNote = !backend
    ? t("Set up the app backend first (Admin → App backend).")
    : !isAdmin
      ? t("Only Social Dance Central admins can switch this.")
      : null;

  // One login to the festival's database serves announcements, code lists and live scores.
  // It lives under Notifications; with that switch off its group body is disabled (PanelGroup),
  // so a wristbands-only festival gets the login in the wristbands group instead.
  const showLogin = (wristbandsOn || (notificationsOn && hasPushKey)) && api !== null;
  const loginInNotifications = plugins.notifications.switch;
  const login = showLogin && (
    <PanelDivision title={t("Database login")} summary={session ? t("Logged in") : t("Not logged in")}>
      <DatabaseLoginUses />
      <FestivalSignIn api={api} intro={t("Log in with an organizer email: we email you a one-time code.")} />
    </PanelDivision>
  );

  return (
    <PanelList scope="notifications">
      <PanelGroup
        id="notifications"
        title={t("Notifications")}
        icon={Bell}
        summary={plugins.notifications.switch ? t("On") : t("Off")}
        toggle={pluginToggle("notifications", t("Notifications"))}
      >
        <PanelNote tone="strong">
          {t("Announcements inbox, push notifications and reminders 10 minutes before bookmarked sessions.")}
        </PanelNote>
        {lockNote && <PanelNote className="mt-1.5">{lockNote}</PanelNote>}
        {notificationsOn && !page.app_timezone && (
          <PanelNote className="mt-1.5">{t("Session reminders are off until the festival time zone is set (Settings → Time zone).")}</PanelNote>
        )}
        {notificationsOn && !hasPushKey && (
          <PanelNote className="mt-1.5">{t("Generate push keys in Admin → App backend, then publish, to send announcements.")}</PanelNote>
        )}
        {notificationsOn && hasPushKey && !session && (
          <PanelNote className="mt-1.5">{t("Log in under Database login below to send announcements.")}</PanelNote>
        )}
        {((showLogin && loginInNotifications) || announcementsReady) && (
          <div className="mt-2">
            {loginInNotifications && login}
            {announcementsReady && (
              <PanelDivision title={t("Subscribers")} summary={subscribersSummary(announcements.stats, t)}>
                <Subscribers api={api} state={announcements} target={sendTarget} />
              </PanelDivision>
            )}
            {announcementsReady && (
              <PanelDivision title={t("New announcement")} summary={when === "now" ? t("Send now") : t("Scheduled")}>
                <Compose api={api} state={announcements} target={sendTarget} when={when} onWhenChange={setWhen} teams={teams} />
              </PanelDivision>
            )}
            {announcementsReady && (
              <PanelDivision title={t("History")} summary={announcements.history ? t("{{count}} announcements", { count: announcements.history.length }) : "—"}>
                <History api={api} state={announcements} />
              </PanelDivision>
            )}
          </div>
        )}
      </PanelGroup>

      <PanelGroup
        id="wristbands"
        title={t("QR code wristbands")}
        icon={QrCode}
        summary={wristbandsOn ? t("On") : t("Off")}
        toggle={pluginToggle("wristbands", t("QR code wristbands"))}
      >
        <PanelNote tone="strong">
          {t("Organizers scan wristbands at /manage in the app; the same QR code opens the attendee's public profile.")}
        </PanelNote>
        {lockNote && <PanelNote className="mt-1.5">{lockNote}</PanelNote>}
        {wristbandsOn && api && (
          <div className="mt-2">
            {!loginInNotifications && login}
            <PanelDivision
              title={t("Wristband address")}
              summary={page.app_wristband_url ? page.app_wristband_url.replace(/^https:\/\//, "") : t("Not set")}
            >
              <WristbandAddress page={page} updatePage={updatePage} />
            </PanelDivision>
            <PanelDivision title={t("Code lists")} summary={t("For the printer")}>
              <CodeLists api={api} page={page} loginAbove={!loginInNotifications} />
            </PanelDivision>
            {session && (
              <PanelDivision title={t("Ticket list")} summary={t("Import")}>
                <TicketImport api={api} />
              </PanelDivision>
            )}
          </div>
        )}
      </PanelGroup>
    </PanelList>
  );
}

/** What the database login is for, so organizers know when they need it. */
function DatabaseLoginUses() {
  const { t } = useTranslation("editor");
  return (
    <div>
      <PanelNote>{t("Your festival's own database stores announcements, subscribers, wristband codes and tickets. Logging in is needed to:")}</PanelNote>
      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-chrome-ink-2">
        <li>{t("send announcements and see subscribers and history (Notifications)")}</li>
        <li>{t("generate, download and print wristband code lists (QR code wristbands)")}</li>
        <li>{t("import the ticket list (QR code wristbands)")}</li>
        <li>{t("publish live scores (Schedule → Teams)")}</li>
      </ul>
    </div>
  );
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
  // A page value that differs from the last one this field wrote came from elsewhere (another
  // editor, undo) and replaces the draft; our own writes don't, so normalisation
  // ("social.x" → "https://social.x") never rewrites what is being typed.
  const { draft, setDraft, commit } = useDraftField(saved, (value) => { updatePage({ app_wristband_url: value || undefined }); });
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
    commit(next);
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
          maxLength={APP_ADDRESS_MAX}
          onChange={(e) => { change(e.target.value); }}
          onBlur={tidy}
          onKeyDown={(e) => { if (e.key === "Enter") tidy(); }}
        />
      </FieldRow>
      {parsed.ok && parsed.temporary && (
        <PanelCallout role="alert" icon={false}>
          {t("This is a temporary hosting address. Connect the app's own domain (for example social.yourfestival.com) before printing, or every wristband will depend on it.")}
        </PanelCallout>
      )}
    </div>
  );
}

interface Batch {
  name: string;
  codes: WristbandCode[];
  attached: number;
  /** Schema 15: the pass the batch is for ("" = any). */
  passKind: string;
}

/** The pass a printed batch is for, editable (bands printed before pass kinds existed get one later). */
function BatchPassKind({ api, batch, onSaved }: { api: OrganizerApi; batch: Batch; onSaved: () => void }) {
  const { t } = useTranslation("editor");
  const [value, setValue] = useState(batch.passKind);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setValue(batch.passKind); }, [batch.passKind]);
  const save = async () => {
    setBusy(true);
    try {
      await api.setBatchPassKind(batch.name, value);
      toast.success(t("Saved"));
      onSaved();
    } catch (err) {
      toast.error(describeError(err, t("Couldn't save the pass of this batch.")));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-1.5 flex gap-1.5">
      <Input value={value} placeholder={t("Any pass")} maxLength={40} aria-label={t("Pass of {{name}}", { name: batch.name })} onChange={(e) => { setValue(e.target.value); }} />
      {value.trim() !== batch.passKind && (
        <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => { void save(); }}>{t("Save")}</Button>
      )}
    </div>
  );
}

/** Generate batches and hand them to the printer. */
function CodeLists({ api, page, loginAbove }: { api: OrganizerApi; page: Page; loginAbove: boolean }) {
  const { t } = useTranslation("editor");
  const session = useOrganizerSessionOf(api);
  const [codes, setCodes] = useState<WristbandCode[] | null>(null);
  const [attachedIds, setAttachedIds] = useState<ReadonlySet<string>>(new Set());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [batchName, setBatchName] = useState("");
  const [passKind, setPassKind] = useState("");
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
    return [...byName.entries()]
      .map(([name, list]) => ({ name, codes: list, attached: list.filter((c) => attachedIds.has(c.id)).length, passKind: list[0]?.pass_kind ?? "" }))
      .reverse();
  }, [codes, attachedIds]);

  if (!session) {
    return (
      <PanelNote>
        {loginAbove
          ? t("Log in first (Database login above) to generate and download code lists.")
          : t("Log in first (Notifications → Database login) to generate and download code lists.")}
      </PanelNote>
    );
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
      const created = await api.createCodes(batchName.trim() || suggestedName, address.origin, howMany, passKind);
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
      const html = await buildPrintSheetHtml(batch.codes, { title: `${resolveAppIdentity(page).name} · ${batch.name}` });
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
        <PanelNote data-testid="codes-point-to">
          {t("New codes point to {{address}}/<code>.", { address: address.origin })}
        </PanelNote>
      ) : (
        <PanelNote>{t("Set the address in the QR code above before generating codes.")}</PanelNote>
      )}
      <div className="space-y-2">
        <FieldRow label={t("Batch name")} help={t("For example the wristband order or the ticket type.")}>
          <Input value={batchName} placeholder={suggestedName} maxLength={80} onChange={(e) => { setBatchName(e.target.value); }} />
        </FieldRow>
        <FieldRow label={t("For which pass")} help={t("Optional: Full pass, Battle pass… The entrance is warned before a band goes on someone with another pass.")}>
          <Input value={passKind} placeholder={t("Any pass")} maxLength={40} onChange={(e) => { setPassKind(e.target.value); }} />
        </FieldRow>
        <FieldRow label={t("Number of codes")} error={countError}>
          <Input type="number" inputMode="numeric" min={1} max={MAX_CODES_PER_BATCH} value={count} onChange={(e) => { setCount(e.target.value); }} />
        </FieldRow>
        <Button type="button" size="sm" className="w-full" disabled={busy || !address.ok || !!countError || !count.trim()} onClick={() => { void generate(); }}>
          <QrCode className="mr-2 h-4 w-4" aria-hidden />
          {busy ? t("Generating…") : t("Generate codes")}
        </Button>
      </div>

      {loadError && <PanelNote tone="danger" role="alert">{loadError}</PanelNote>}
      {codes && batches.length === 0 && <PanelNote>{t("No code lists yet.")}</PanelNote>}
      <ul className="space-y-2" aria-label={t("Code lists")}>
        {batches.map((batch) => (
          <li key={batch.name} className="rounded-chrome border border-chrome-line p-2" data-testid="code-batch">
            <div className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate text-[12.5px] font-semibold text-chrome-ink">{batch.name}</span>
              <PanelNote as="span" className="shrink-0">
                {t("{{count}} codes · {{attached}} attached", { count: batch.codes.length, attached: batch.attached })}
              </PanelNote>
            </div>
            <PanelNote className="truncate">{batch.codes[0]?.base_url.replace(/^https:\/\//, "")}</PanelNote>
            <BatchPassKind api={api} batch={batch} onSaved={() => { void reload(); }} />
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
      <PanelNote>
        {t("Send the CSV to printers that create the QR codes themselves (print the qr_text column as the QR, the code under it). Send the print sheet, saved as PDF, to printers that want the artwork.")}
      </PanelNote>

      <ConfirmDialog
        target={confirmDelete}
        onClose={() => { setConfirmDelete(null); }}
        onConfirm={(batch) => { void remove(batch); }}
        title={(batch) => t("Delete {{name}}?", { name: batch.name })}
        description={(batch) => t("Its {{count}} codes stop being recognised as yours. Only do this if the batch was never printed.", { count: batch.codes.length })}
        confirmLabel={t("Delete")}
        cancelLabel={t("Cancel")}
      />
    </div>
  );
}
