/**
 * @file Announcements.tsx
 * @description The announcement composer of the Notifications tab (port of the
 * original festival app's admin notifications page), rendered as sections of the
 * Notifications group in NotificationsPanel once the plugin is on and the
 * organizer is logged in to the festival project: subscriber count with a
 * stale clean-up, a compose form (type — info, schedule change or urgent, schema 10, or
 * a house of Teams & scores, schema 25, offered while that plugin is on and has teams:
 * the house's name and colour stand in for the type, and "Only this house" sends it to
 * the house's members only — title, message, optional link; send now or schedule) and
 * the history with delivery counts and each announcement's type or house. Any announcement in the history can be deleted
 * (after a confirmation): the row leaves the festival project, so every phone's inbox
 * drops it on its next read (use-announcement-inbox.ts); push notifications already
 * shown on a phone can't be taken back. Announcements are rows in the
 * festival project; "send now" also asks the published app's server to push them
 * straight away, otherwise its minute timer does. That request carries the
 * organizer's festival-project access token, so it only goes to the page's
 * `app_published_url` — an https origin only an SDC admin can set (Admin → App
 * backend; guarded on the collab server and in the database), never to the
 * editable `canonical_url` (see `resolveSendTarget`). Nothing here touches the
 * editor's own database.
 */
import { useCallback, useEffect, useState, type SyntheticEvent } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { RefreshCw, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import type { Announcement, OrganizerApi, PushStats } from "@/lib/public/organizer-api";
import { organizerErrorMessage } from "@/lib/editor/organizer-errors";
import { parsePublishedAppUrl } from "@shared/app-backend";
import { ANNOUNCEMENT_KINDS, DEFAULT_ANNOUNCEMENT_KIND, announcementTeamColor, teamMatchKeys, type AnnouncementKind } from "@shared/announcement-kinds";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { PublicScheduleTeam } from "@/lib/public/schedule";
import { useAuthStore } from "@/store/auth-store";
import { i18nextEditor } from "@/i18n/i18n";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { ConfirmDialog } from "@/components/editor/shared/ConfirmDialog";
import { removeStorageItemsWithPrefix } from "@/lib/storage";
import { pad2 } from "@/lib/utils";

const allowLocalDev = import.meta.env.DEV;

/** The app server's dispatch / prune calls may fan out to many subscribers: give them a minute. */
const APP_SERVER_CALL_TIMEOUT_MS = 60_000;
/** A "later" announcement may be at most this far in the past (a form left open a moment). */
const SCHEDULE_PAST_TOLERANCE_MS = 60_000;
/** The schedule field opens one hour from now. */
const DEFAULT_SCHEDULE_OFFSET_MS = 60 * 60 * 1000;

/**
 * Where "Send now" / "Clean" may send the organizer's festival-project access token:
 * the page's `app_published_url` and nothing else. Only an SDC admin can set it
 * (ADMIN_ONLY_PAGE_FIELDS on the collab server, protect_page_settings_admin_fields
 * in the database), so a page editor cannot point the token elsewhere — unlike
 * `canonical_url`, which any page editor can change and is never used here. Only an
 * https origin qualifies (plain http only for loopback in dev); anything else counts
 * as unset and nothing is sent.
 */
export type SendTarget = { status: "ready"; origin: string } | { status: "unset" };

export function resolveSendTarget(appPublishedUrl: string | undefined | null): SendTarget {
  const parsed = parsePublishedAppUrl(appPublishedUrl ?? "", { allowLocalDev });
  return parsed.ok ? { status: "ready", origin: parsed.origin } : { status: "unset" };
}

/**
 * #619 kept a per-browser "This is my app's address" confirmation under
 * `sdc-editor:app-origin:<project url>`. The admin-only setting replaces it, so the
 * old confirmations are dropped (they are never read again).
 */
export const LEGACY_TRUSTED_ORIGIN_PREFIX = "sdc-editor:app-origin:";

export function forgetLegacyTrustedOrigins(): void {
  // Storage unavailable: nothing to clean up (the sweep ends quietly).
  removeStorageItemsWithPrefix(LEGACY_TRUSTED_ORIGIN_PREFIX);
}

/** Never put the bearer token on a request to anything but a vetted https origin. */
function assertSafeOrigin(siteOrigin: string): void {
  const parsed = parsePublishedAppUrl(siteOrigin, { allowLocalDev });
  if (!parsed.ok || parsed.origin !== siteOrigin) throw new Error(i18nextEditor.t("Refusing to send the organizer sign-in to an untrusted address."));
}

/** The sentence explaining why the editor can't ask the app to send right away. */
function useUnsetTargetMessage(): string {
  const { t } = useTranslation("editor");
  const isAdmin = useAuthStore((state) => state.isAdmin);
  return isAdmin
    ? t("Set the published app address in Admin → App backend so the editor can ask the app to send right away.")
    : t("Ask a Social Dance Central admin to set the published app address (Admin → App backend) so the editor can ask the app to send right away.");
}

/** Why the editor can't ask the app to send right away (nothing when it can). */
function SendTargetNotice({ target }: { target: SendTarget }) {
  const message = useUnsetTargetMessage();
  if (target.status === "ready") return null;
  return <PanelNote>{message}</PanelNote>;
}

/**
 * The text to show for a failed organizer / app call: a festival-project error in the
 * editor's language (`organizerErrorMessage`, shared with "Publish scores"), any other
 * error's own message, else the (translated) fallback. The ONE error describer of the
 * notifications panel; callers with a more specific situation pass their own fallback.
 */
export function describeError(error: unknown, fallback: string = i18nextEditor.t("Something went wrong.")): string {
  return organizerErrorMessage(error, fallback);
}

/** The composer's and history's name of each announcement type (the app shows its own, translated, labels). */
function useKindLabels(): Record<AnnouncementKind, string> {
  const { t } = useTranslation("editor");
  return { info: t("Info"), schedule: t("Schedule change"), urgent: t("Urgent"), team: t("House") };
}

/** A house's name as the app shows it (the scoreboard's rule). */
const houseName = (team: PublicScheduleTeam): string => team.name || team.fullName;

/** The house's colour swatch (decorative: the name is always written). */
function HouseSwatch({ color }: { color: string | null | undefined }) {
  return <span className="inline-block h-3 w-3 shrink-0 rounded-full border border-chrome-line" style={{ backgroundColor: announcementTeamColor(color) ?? "transparent" }} aria-hidden />;
}

/** A timestamp as a short date and time in the editor language (toasts and the history list). */
function formatDate(iso: string, language: string): string {
  return new Date(iso).toLocaleString(language, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** `datetime-local` value (local time) for a Date. */
function toLocalInput(date: Date): string {
  return `${String(date.getFullYear())}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

type DispatchResult = { ok: true; results: { id: string; sent: number; failed: number }[] } | { ok: false; error?: string };

/** Ask the published app's server to send due announcements now (organizer bearer). */
async function dispatchNow(api: OrganizerApi, siteOrigin: string): Promise<DispatchResult> {
  assertSafeOrigin(siteOrigin);
  const token = await api.accessToken();
  const res = await fetch(`${siteOrigin}/api/v1/announcements/dispatch`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    credentials: "omit",
    signal: AbortSignal.timeout(APP_SERVER_CALL_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${String(res.status)}`);
  return (await res.json()) as DispatchResult;
}

export interface AnnouncementsState {
  stats: PushStats | null;
  history: Announcement[] | null;
  loadError: string | null;
  reload: () => Promise<void>;
  setHistory: (update: (h: Announcement[] | null) => Announcement[] | null) => void;
}

/** Stats + history shared by the three groups; loaded once per signed-in client. */
export function useAnnouncements(api: OrganizerApi | null): AnnouncementsState {
  const [stats, setStats] = useState<PushStats | null>(null);
  const [history, setHistory] = useState<Announcement[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    if (!api) return;
    setLoadError(null);
    try {
      const [s, h] = await Promise.all([api.pushStats(), api.listAnnouncements()]);
      setStats(s);
      setHistory(h);
    } catch (err) {
      setLoadError(describeError(err));
    }
  }, [api]);
  // Once per client: `reload` only changes when `api` does.
  useEffect(() => {
    void reload();
  }, [reload]);
  return { stats, history, loadError, reload, setHistory };
}

export function subscribersSummary(stats: PushStats | null, t: (key: string, options?: Record<string, unknown>) => string): string {
  return stats ? t("{{count}} phones", { count: stats.subscribers }) : "—";
}

export function Subscribers({ api, state, target }: { api: OrganizerApi; state: AnnouncementsState; target: SendTarget }) {
  const { t } = useTranslation("editor");
  const [cleaning, setCleaning] = useState(false);
  const { stats, loadError, reload } = state;
  const clean = async () => {
    if (target.status !== "ready") return;
    const siteOrigin = target.origin;
    setCleaning(true);
    try {
      assertSafeOrigin(siteOrigin);
      const token = await api.accessToken();
      const res = await fetch(`${siteOrigin}/api/v1/push/prune`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, credentials: "omit", signal: AbortSignal.timeout(APP_SERVER_CALL_TIMEOUT_MS) });
      const result = (await res.json().catch(() => null)) as { ok?: boolean; removed?: number; remaining?: number | null } | null;
      if (!res.ok || !result?.ok) throw new Error(`HTTP ${String(res.status)}`);
      toast.success(result.removed ? t("Removed {{count}} stale subscriptions.", { count: result.removed }) : t("No stale subscriptions."));
      await reload();
    } catch {
      toast.error(t("The published app at {{origin}} didn't answer.", { origin: siteOrigin }));
    } finally {
      setCleaning(false);
    }
  };
  return (
    <div className="space-y-2">
      <p className="text-[24px] font-bold leading-none text-chrome-accent" aria-live="polite">{stats ? stats.subscribers : "—"}</p>
      <PanelNote>
        {stats && stats.stale > 0
          ? t("{{count}} of them failed the last two sends (app removed or data cleared). Clean them to keep the count accurate.", { count: stats.stale })
          : t("Phones that allowed notifications in the app. Subscriptions the push service rejects are dropped automatically.")}
      </PanelNote>
      <div className="flex gap-2">
        <Button type="button" size="sm" variant="secondary" onClick={() => { void reload(); }}>
          <RefreshCw className="mr-1 h-3.5 w-3.5" />
          {t("Refresh")}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={cleaning || target.status !== "ready"} onClick={() => { void clean(); }}>
          <Trash2 className="mr-1 h-3.5 w-3.5" />
          {cleaning ? t("Cleaning…") : t("Clean stale subscriptions")}
        </Button>
      </div>
      <SendTargetNotice target={target} />
      {loadError && <PanelNote tone="danger" role="alert">{loadError}</PanelNote>}
    </div>
  );
}

const NO_TEAMS: readonly PublicScheduleTeam[] = [];

export function Compose({ api, state, target, when, onWhenChange, teams = NO_TEAMS }: {
  api: OrganizerApi;
  state: AnnouncementsState;
  target: SendTarget;
  when: "now" | "later";
  onWhenChange: (when: "now" | "later") => void;
  /** The festival's houses while Teams & scores is on (empty otherwise): the House type is offered with them. */
  teams?: readonly PublicScheduleTeam[];
}) {
  const { t, i18n } = useTranslation("editor");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("");
  const [chosenKind, setKind] = useState<AnnouncementKind>(DEFAULT_ANNOUNCEMENT_KIND);
  const [teamId, setTeamId] = useState("");
  const [teamOnly, setTeamOnly] = useState(false);
  const kindLabels = useKindLabels();
  const kinds: readonly AnnouncementKind[] = teams.length > 0 ? ANNOUNCEMENT_KINDS : ANNOUNCEMENT_KINDS.filter((k) => k !== "team");
  // Teams switched off (or emptied) while House was picked: back to info.
  const kind = kinds.includes(chosenKind) ? chosenKind : DEFAULT_ANNOUNCEMENT_KIND;
  const team = kind === "team" ? teams.find((x) => x.id === teamId) ?? teams[0] : undefined;
  const [at, setAt] = useState(() => toLocalInput(new Date(Date.now() + DEFAULT_SCHEDULE_OFFSET_MS)));
  const [sending, setSending] = useState(false);
  const unsetMessage = useUnsetTargetMessage();

  const send = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim()) {
      toast.error(t("Enter a title."));
      return;
    }
    const publishAt = when === "later" ? new Date(at) : null;
    if (when === "later" && (!publishAt || Number.isNaN(publishAt.getTime()) || publishAt.getTime() < Date.now() - SCHEDULE_PAST_TOLERANCE_MS)) {
      toast.error(t("Pick a time in the future."));
      return;
    }
    setSending(true);
    try {
      await api.createAnnouncement({
        title, body, url, kind, publish_at: publishAt ? publishAt.toISOString() : undefined,
        team: team ? { name: houseName(team), color: team.color, keys: teamMatchKeys(team), only: teamOnly } : undefined,
      });
      setTitle("");
      setBody("");
      setUrl("");
      setKind(DEFAULT_ANNOUNCEMENT_KIND);
      setTeamOnly(false);
      if (publishAt) {
        toast.success(t("Scheduled for {{time}}. The app sends it then.", { time: formatDate(publishAt.toISOString(), i18n.language) }));
      } else if (target.status === "ready") {
        const siteOrigin = target.origin;
        try {
          const result = await dispatchNow(api, siteOrigin);
          const sent = result.ok ? result.results.reduce((n, r) => n + r.sent, 0) : 0;
          const failed = result.ok ? result.results.reduce((n, r) => n + r.failed, 0) : 0;
          if (result.ok) toast.success(failed ? t("Sent. {{sent}} delivered, {{count}} failed.", { sent, count: failed }) : t("Sent to {{count}} phones.", { count: sent }));
          else toast.message(t("Saved. The app sends it within a minute."), { description: t("The app's server could not send right away: {{error}}", { error: result.error ?? "" }) });
        } catch {
          toast.message(t("Saved. The app sends it within a minute."), { description: t("The published app at {{origin}} didn't answer.", { origin: siteOrigin }) });
        }
      } else {
        // No published app address: nothing is sent; the app's minute timer delivers it.
        toast.message(t("Saved. The app sends it within a minute."), { description: unsetMessage });
      }
      await state.reload();
    } catch (err) {
      toast.error(describeError(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={(e) => { void send(e); }} className="space-y-3">
      <div className="space-y-1.5" data-announcement-type>
        <ChromeSegmented
          ariaLabel={t("Announcement type")}
          value={kind}
          onChange={setKind}
          options={kinds.map((k) => ({ value: k, label: kindLabels[k] }))}
        />
        <PanelNote>{kind === "team"
          ? t("The house's name comes before the title on the notification, and the app shows it in the house's colour.")
          : t("Shown in the app's inbox and on the notification: a schedule change or an urgent announcement is named before its title.")}</PanelNote>
      </div>
      {team && (
        <div className="space-y-1" data-announcement-house>
          <FieldRow label={t("House")}>
            <Select value={team.id} onValueChange={(v) => { if (v) setTeamId(v); }}>
              <SelectTrigger className="h-9 w-full" aria-label={t("House")}>
                <SelectValue>
                  {() => (
                    <span className="flex items-center gap-2">
                      <HouseSwatch color={team.color} />
                      {houseName(team)}
                    </span>
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {teams.map((x) => (
                  <SelectItem key={x.id} value={x.id}>
                    <span className="flex items-center gap-2">
                      <HouseSwatch color={x.color} />
                      {houseName(x)}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldRow>
          <ChromeSwitchRow
            label={t("Only this house")}
            checked={teamOnly}
            onChange={setTeamOnly}
            help={teamOnly
              ? t("Only attendees signed in to an account whose ticket is in {{house}} get it and see it in the app. Phones without an account don't.", { house: houseName(team) })
              : t("Everyone gets it, named after {{house}}.", { house: houseName(team) })}
          />
        </div>
      )}
      <FieldRow label={t("Title")}>
        <Input value={title} maxLength={200} onChange={(e) => { setTitle(e.target.value); }} placeholder={t("Doors open at 8")} />
      </FieldRow>
      <FieldRow label={t("Message")}>
        <Textarea value={body} rows={4} maxLength={4000} onChange={(e) => { setBody(e.target.value); }} placeholder={t("What attendees should know")} aria-label={t("Message")} />
      </FieldRow>
      <FieldRow label={t("Link (optional)")} help={t("Opens when the notification is tapped: a page of the app (/schedule), or an https link, which opens in the browser.")}>
        <Input value={url} onChange={(e) => { setUrl(e.target.value); }} placeholder="/schedule" spellCheck={false} />
      </FieldRow>
      <ChromeSegmented
        ariaLabel={t("When")}
        value={when}
        onChange={(v) => { onWhenChange(v === "later" ? "later" : "now"); }}
        options={[{ value: "now", label: t("Send now") }, { value: "later", label: t("Schedule") }]}
      />
      {when === "later" && (
        <FieldRow label={t("Send at")} help={t("Your local time. The app sends it within a minute of this time.")}>
          <Input type="datetime-local" value={at} onChange={(e) => { setAt(e.target.value); }} aria-label={t("Send at")} />
        </FieldRow>
      )}
      <Button type="submit" size="sm" className="w-full" disabled={sending}>
        <Send className="mr-1 h-4 w-4" />
        {sending
          ? t("Sending…")
          : when === "later" ? t("Schedule announcement")
            : team && teamOnly ? t("Send to {{house}}", { house: houseName(team) }) : t("Send to all subscribers")}
      </Button>
      {when === "now" && <SendTargetNotice target={target} />}
    </form>
  );
}

export function History({ api, state }: { api: OrganizerApi; state: AnnouncementsState }) {
  const { t, i18n } = useTranslation("editor");
  const kindLabels = useKindLabels();
  const { history, setHistory } = state;
  const [confirmDelete, setConfirmDelete] = useState<Announcement | null>(null);
  const remove = async (announcement: Announcement) => {
    try {
      await api.deleteAnnouncement(announcement.id);
      setHistory((h) => (h ? h.filter((a) => a.id !== announcement.id) : h));
    } catch (err) {
      toast.error(describeError(err));
    }
  };
  const status = (a: Announcement): string => {
    const delivery = a.announcement_deliveries?.[0];
    if (a.sent_at && delivery) {
      return t("Sent {{time}} · {{sent}} delivered · {{failed}} failed", { time: formatDate(a.sent_at, i18n.language), sent: delivery.sent, failed: delivery.failed });
    }
    if (a.sent_at) return t("Sending… {{time}}", { time: formatDate(a.sent_at, i18n.language) });
    if (new Date(a.publish_at).getTime() > Date.now()) return t("Scheduled for {{time}}", { time: formatDate(a.publish_at, i18n.language) });
    return t("Waiting for the app to send it (within a minute).");
  };
  if (!history) return <PanelNote>{t("Loading…")}</PanelNote>;
  if (history.length === 0) return <PanelNote>{t("No announcements sent yet.")}</PanelNote>;
  // Not sent yet: deleting it cancels it. Sent: it leaves every phone's inbox.
  const pending = (a: Announcement) => !a.sent_at && new Date(a.publish_at).getTime() > Date.now();
  return (
    <>
      <ul className="space-y-2">
        {history.map((a) => (
          <li key={a.id} className="rounded-chrome border border-chrome-line bg-chrome-surface-2 p-2.5">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12.5px] font-bold text-chrome-ink">
                  {a.kind === "team" && a.team ? (
                    <span data-history-kind={a.kind} className="mr-1.5 inline-flex items-center gap-1 font-semibold" style={{ color: announcementTeamColor(a.team_color) }}>
                      <HouseSwatch color={a.team_color} />
                      {a.team_only ? t("{{house}} only", { house: a.team }) : a.team} ·
                    </span>
                  ) : a.kind !== DEFAULT_ANNOUNCEMENT_KIND && <span data-history-kind={a.kind} className="mr-1.5 font-semibold text-chrome-accent">{kindLabels[a.kind]} ·</span>}
                  {a.title}
                </p>
                {a.body && <PanelNote tone="strong" className="line-clamp-3 whitespace-pre-line">{a.body}</PanelNote>}
                <PanelNote className="mt-1">{status(a)}</PanelNote>
              </div>
              <Button type="button" size="sm" variant="ghost" aria-label={t("Delete “{{title}}”", { title: a.title })} onClick={() => { setConfirmDelete(a); }}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        target={confirmDelete}
        onClose={() => { setConfirmDelete(null); }}
        onConfirm={(a) => { void remove(a); }}
        title={(a) => t("Delete “{{title}}”?", { title: a.title })}
        description={(a) => (pending(a)
          ? t("It won't be sent.")
          : t("It disappears from the announcements inbox on every phone within a couple of minutes. Push notifications already shown on a phone can't be taken back."))}
        confirmLabel={t("Delete")}
        cancelLabel={t("Cancel")}
      />
    </>
  );
}
