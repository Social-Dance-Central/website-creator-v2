/**
 * @file AnnouncementsPanel.tsx
 * @description The Announcements tab of `/manage`, for admins only (the same people who
 * compose announcements in the website editor's Notifications tab): a port of that composer
 * so an admin can send or schedule a push announcement from the staff app on their phone,
 * without opening the editor. Three parts, like the editor:
 *
 * - Subscribers: how many phones allowed notifications, and a "clean stale" that asks the
 *   app server to drop the subscriptions that keep failing.
 * - Compose: the type (info, schedule change or urgent — schema 10 — or a house of Teams &
 *   scores, schema 25, offered while that plugin has teams, with "Only this house"), a title,
 *   message and optional link, sent now or scheduled.
 * - History: the announcements sent or scheduled, each deletable (a two-tap confirm): the row
 *   leaves the festival project, so every phone's inbox drops it on its next read.
 *
 * Announcements are rows in the festival's own Supabase project; the insert is admin-only at
 * the database (`is_app_organizer()` = admin, schema 16), so this tab only needs the same
 * admin gate the other admin tabs use. `/manage` runs on the published app's origin, so
 * "send now" and "clean stale" post to that same origin ({@link appDispatch}) with the
 * organizer's festival-project token; a scheduled or unsent row is delivered by the app
 * server's minute timer regardless. Nothing here touches the editor's own database.
 * Export-safe.
 */
import { useCallback, useEffect, useState, type SyntheticEvent } from "react";
import { RefreshCw, Send, Trash2 } from "lucide-react";
import type { Announcement, OrganizerApi, PushStats } from "@/lib/public/organizer-api";
import { ANNOUNCEMENT_KINDS, DEFAULT_ANNOUNCEMENT_KIND, announcementTeamColor, teamMatchKeys, type AnnouncementKind } from "@shared/announcement-kinds";
import type { PublicScheduleTeam } from "@/lib/public/schedule";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { pad2 } from "@/lib/utils";
import { ErrorNotice } from "./ErrorNotice";
import { ghostButton, inputClass, primaryButton, useManageText, type ManageText } from "./manage-ui";

/** The app server's dispatch / prune calls fan out to every subscriber: give them a minute. */
const APP_SERVER_CALL_TIMEOUT_MS = 60_000;
/** A "later" announcement may be at most this far in the past (a form left open a moment). */
const SCHEDULE_PAST_TOLERANCE_MS = 60_000;
/** The schedule field opens one hour from now. */
const DEFAULT_SCHEDULE_OFFSET_MS = 60 * 60 * 1000;

const KIND_TEXT: Record<AnnouncementKind, "annKindInfo" | "annKindSchedule" | "annKindUrgent" | "annKindHouse"> = {
  info: "annKindInfo",
  schedule: "annKindSchedule",
  urgent: "annKindUrgent",
  team: "annKindHouse",
};

/** A house's name as the app shows it (the scoreboard's rule). */
const houseName = (team: PublicScheduleTeam): string => team.name || team.fullName;

/** A timestamp as a short date and time in the site language (the history list and toasts). */
function formatDate(iso: string, lang: string): string {
  return new Date(iso).toLocaleString(lang, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** `datetime-local` value (local time) for a Date. */
function toLocalInput(date: Date): string {
  return `${String(date.getFullYear())}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

type DispatchResult = { ok: true; results: { id: string; sent: number; failed: number }[] } | { ok: false; error?: string };

/**
 * Post to the app server on the current origin (where `/manage` is served) with the
 * organizer's festival-project token. A relative path keeps it same-origin, so the token
 * never leaves the app it belongs to.
 */
async function appDispatch(api: OrganizerApi, path: string): Promise<Response> {
  const token = await api.accessToken();
  return fetch(path, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    credentials: "omit",
    signal: AbortSignal.timeout(APP_SERVER_CALL_TIMEOUT_MS),
  });
}

interface State {
  stats: PushStats | null;
  history: Announcement[] | null;
  reload: () => Promise<void>;
  setHistory: (update: (h: Announcement[] | null) => Announcement[] | null) => void;
}

/** Stats + history, loaded once per signed-in client and after each send or delete. */
function useAnnouncements(api: OrganizerApi, onError: (err: unknown) => void): State {
  const [stats, setStats] = useState<PushStats | null>(null);
  const [history, setHistory] = useState<Announcement[] | null>(null);
  const reload = useCallback(async () => {
    try {
      const [s, h] = await Promise.all([api.pushStats(), api.listAnnouncements()]);
      setStats(s);
      setHistory(h);
    } catch (err) {
      onError(err);
    }
  }, [api, onError]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { stats, history, reload, setHistory };
}

const NO_TEAMS: readonly PublicScheduleTeam[] = [];

export function AnnouncementsPanel({ api, teams = NO_TEAMS }: { api: OrganizerApi; teams?: readonly PublicScheduleTeam[] }) {
  const text = useManageText();
  const lang = usePublicLanguageCode();
  const [error, setError] = useState<unknown>(null);
  const onError = useCallback((err: unknown) => { setError(err); }, []);
  const state = useAnnouncements(api, onError);

  return (
    <div className="flex flex-col gap-4" data-testid="announcements-panel">
      {error !== null && <ErrorNotice error={error} className="text-sm text-red-700" />}
      <Subscribers api={api} state={state} text={text} />
      <Compose api={api} state={state} teams={teams} text={text} lang={lang} onError={onError} />
      <History api={api} state={state} text={text} lang={lang} onError={onError} />
    </div>
  );
}

function Subscribers({ api, state, text }: { api: OrganizerApi; state: State; text: ManageText }) {
  const { stats, reload } = state;
  const [cleaning, setCleaning] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const clean = async () => {
    setCleaning(true);
    setNote(null);
    try {
      const res = await appDispatch(api, "/api/v1/push/prune");
      const result = (await res.json().catch(() => null)) as { ok?: boolean; removed?: number } | null;
      if (!res.ok || !result?.ok) throw new Error(`HTTP ${String(res.status)}`);
      setNote(result.removed ? text("annCleaned", { count: result.removed }) : text("annCleanedNone"));
      await reload();
    } catch {
      setNote(text("annServerSilent"));
    } finally {
      setCleaning(false);
    }
  };
  return (
    <div className="rounded-2xl border border-border bg-card p-4 text-card-foreground">
      <p className="text-sm font-semibold text-muted-foreground">{text("annSubscribersTitle")}</p>
      <p className="mt-1 text-3xl font-bold leading-none" aria-live="polite">{stats ? stats.subscribers : "—"}</p>
      <p className="mt-2 text-sm text-muted-foreground">
        {stats && stats.stale > 0 ? text("annStaleNote", { count: stats.stale }) : text("annPhonesNote")}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={ghostButton} onClick={() => { void reload(); }}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" /> {text("annRefresh")}
        </button>
        <button type="button" className={ghostButton} disabled={cleaning} onClick={() => { void clean(); }}>
          <Trash2 className="h-4 w-4" aria-hidden="true" /> {cleaning ? text("annCleaning") : text("annClean")}
        </button>
      </div>
      {note !== null && <p className="mt-2 text-sm text-muted-foreground" role="status">{note}</p>}
    </div>
  );
}

function Compose({ api, state, teams, text, lang, onError }: {
  api: OrganizerApi;
  state: State;
  teams: readonly PublicScheduleTeam[];
  text: ManageText;
  lang: string;
  onError: (err: unknown) => void;
}) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("");
  const [chosenKind, setKind] = useState<AnnouncementKind>(DEFAULT_ANNOUNCEMENT_KIND);
  const [teamId, setTeamId] = useState("");
  const [teamOnly, setTeamOnly] = useState(false);
  const [when, setWhen] = useState<"now" | "later">("now");
  const [at, setAt] = useState(() => toLocalInput(new Date(Date.now() + DEFAULT_SCHEDULE_OFFSET_MS)));
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const kinds: readonly AnnouncementKind[] = teams.length > 0 ? ANNOUNCEMENT_KINDS : ANNOUNCEMENT_KINDS.filter((k) => k !== "team");
  // Teams switched off (or emptied) while House was picked: back to info.
  const kind = kinds.includes(chosenKind) ? chosenKind : DEFAULT_ANNOUNCEMENT_KIND;
  const team = kind === "team" ? teams.find((x) => x.id === teamId) ?? teams[0] : undefined;

  const send = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNote(null);
    if (!title.trim()) {
      setNote(text("annEnterTitle"));
      return;
    }
    const publishAt = when === "later" ? new Date(at) : null;
    if (when === "later" && (!publishAt || Number.isNaN(publishAt.getTime()) || publishAt.getTime() < Date.now() - SCHEDULE_PAST_TOLERANCE_MS)) {
      setNote(text("annFutureTime"));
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
        setNote(text("annScheduledFor", { time: formatDate(publishAt.toISOString(), lang) }));
      } else {
        // On the app's own origin: ask it to send now; the minute timer is the fallback.
        try {
          const res = await appDispatch(api, "/api/v1/announcements/dispatch");
          const result = (await res.json().catch(() => null)) as DispatchResult | null;
          if (res.ok && result?.ok) {
            const sent = result.results.reduce((n, r) => n + r.sent, 0);
            const failed = result.results.reduce((n, r) => n + r.failed, 0);
            setNote(failed ? text("annSentPartial", { sent, failed }) : text("annSentTo", { count: sent }));
          } else {
            setNote(text("annSavedMinute"));
          }
        } catch {
          setNote(text("annSavedMinute"));
        }
      }
      await state.reload();
    } catch (err) {
      onError(err);
    } finally {
      setSending(false);
    }
  };

  const selectClass = "w-full rounded-xl border border-border bg-card px-3 py-2.5 text-base text-card-foreground outline-none focus:ring-2 focus:ring-primary";

  return (
    <form onSubmit={(e) => { void send(e); }} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-card-foreground">
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {text("annType")}
        <select value={kind} onChange={(e) => { setKind(e.target.value as AnnouncementKind); }} aria-label={text("annType")} className={selectClass}>
          {kinds.map((k) => <option key={k} value={k}>{text(KIND_TEXT[k])}</option>)}
        </select>
      </label>
      {team && (
        <>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {text("annHouse")}
            <select value={team.id} onChange={(e) => { if (e.target.value) setTeamId(e.target.value); }} aria-label={text("annHouse")} className={selectClass}>
              {teams.map((x) => <option key={x.id} value={x.id}>{houseName(x)}</option>)}
            </select>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={teamOnly} onChange={(e) => { setTeamOnly(e.target.checked); }} className="mt-1 h-4 w-4 shrink-0" />
            <span>
              <span className="font-semibold">{text("annOnlyHouse")}</span>
              <span className="block text-muted-foreground">
                {teamOnly ? text("annOnlyHouseOn", { house: houseName(team) }) : text("annOnlyHouseOff", { house: houseName(team) })}
              </span>
            </span>
          </label>
        </>
      )}
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {text("annTitleLabel")}
        <input value={title} maxLength={200} onChange={(e) => { setTitle(e.target.value); }} placeholder={text("annTitlePlaceholder")} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {text("annMessage")}
        <textarea value={body} rows={4} maxLength={4000} onChange={(e) => { setBody(e.target.value); }} placeholder={text("annMessagePlaceholder")} className={`${inputClass} resize-y`} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {text("annLink")}
        <input value={url} onChange={(e) => { setUrl(e.target.value); }} placeholder="/schedule" spellCheck={false} className={inputClass} />
        <span className="font-normal text-muted-foreground">{text("annLinkHint")}</span>
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {text("annWhen")}
        <select value={when} onChange={(e) => { setWhen(e.target.value === "later" ? "later" : "now"); }} aria-label={text("annWhen")} className={selectClass}>
          <option value="now">{text("annNow")}</option>
          <option value="later">{text("annLater")}</option>
        </select>
      </label>
      {when === "later" && (
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {text("annSendAt")}
          <input type="datetime-local" value={at} onChange={(e) => { setAt(e.target.value); }} aria-label={text("annSendAt")} className={inputClass} />
          <span className="font-normal text-muted-foreground">{text("annSendAtHint")}</span>
        </label>
      )}
      <button type="submit" className={`${primaryButton} w-full`} disabled={sending}>
        <Send className="h-4 w-4" aria-hidden="true" />
        {sending
          ? text("annSending")
          : when === "later" ? text("annScheduleBtn")
            : team && teamOnly ? text("annSendHouse", { house: houseName(team) }) : text("annSendAll")}
      </button>
      {note !== null && <p className="text-sm text-muted-foreground" role="status">{note}</p>}
    </form>
  );
}

/** A row's one-line status: sent (with delivery counts), sending, scheduled, or about to go. */
function announcementStatus(a: Announcement, text: ManageText, lang: string): string {
  const delivery = a.announcement_deliveries?.[0];
  if (a.sent_at && delivery) return text("annStatusSent", { time: formatDate(a.sent_at, lang), sent: delivery.sent, failed: delivery.failed });
  if (a.sent_at) return text("annStatusSending", { time: formatDate(a.sent_at, lang) });
  if (new Date(a.publish_at).getTime() > Date.now()) return text("annStatusScheduled", { time: formatDate(a.publish_at, lang) });
  return text("annStatusWaiting");
}

/** One announcement card, with its two-tap delete confirm. Shared by both lists. */
function AnnouncementRow({ a, confirmId, setConfirmId, remove, text, lang }: {
  a: Announcement;
  confirmId: string | null;
  setConfirmId: (id: string | null) => void;
  remove: (id: string) => void;
  text: ManageText;
  lang: string;
}) {
  return (
    <li className="rounded-xl border border-border bg-background p-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">
            {a.kind === "team" && a.team ? (
              <span className="mr-1.5 inline-flex items-center gap-1 font-semibold" style={{ color: announcementTeamColor(a.team_color) ?? undefined }}>
                <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-border" style={{ backgroundColor: announcementTeamColor(a.team_color) ?? "transparent" }} aria-hidden />
                {a.team_only ? text("annHouseOnly", { house: a.team }) : a.team} ·
              </span>
            ) : a.kind !== DEFAULT_ANNOUNCEMENT_KIND && <span className="mr-1.5 font-semibold text-primary">{text(KIND_TEXT[a.kind])} ·</span>}
            {a.title}
          </p>
          {a.body && <p className="mt-0.5 whitespace-pre-line text-sm text-muted-foreground line-clamp-3">{a.body}</p>}
          <p className="mt-1 text-xs text-muted-foreground">{announcementStatus(a, text, lang)}</p>
        </div>
        {confirmId === a.id ? (
          <span className="flex shrink-0 items-center gap-1">
            <button type="button" className="rounded-full bg-red-600 px-2.5 py-1 text-xs font-semibold text-white" onClick={() => { remove(a.id); }}>{text("annConfirmDelete")}</button>
            <button type="button" className="rounded-full px-2.5 py-1 text-xs font-semibold text-muted-foreground" onClick={() => { setConfirmId(null); }}>{text("annCancel")}</button>
          </span>
        ) : (
          <button type="button" className="shrink-0 rounded-full p-2" aria-label={text("annDeleteOf", { title: a.title })} onClick={() => { setConfirmId(a.id); }}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </li>
  );
}

function History({ api, state, text, lang, onError }: { api: OrganizerApi; state: State; text: ManageText; lang: string; onError: (err: unknown) => void }) {
  const { history, setHistory } = state;
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const remove = (id: string) => {
    setConfirmId(null);
    void (async () => {
      try {
        await api.deleteAnnouncement(id);
        setHistory((h) => (h ? h.filter((a) => a.id !== id) : h));
      } catch (err) {
        onError(err);
      }
    })();
  };

  if (history === null) {
    return (
      <div className="rounded-2xl border border-border bg-card p-4 text-card-foreground">
        <p className="mb-2 text-sm font-semibold text-muted-foreground">{text("annHistory")}</p>
        <p className="text-sm text-muted-foreground">{text("loading")}</p>
      </div>
    );
  }

  // "Scheduled" = a future send the app hasn't run yet, soonest first so the next to go
  // leads. Everything else — already sent, mid-send, or a "now" message waiting for the
  // minute timer — stays in History (kept in the API's publish_at.desc order).
  const scheduled = history
    .filter((a) => !a.sent_at && new Date(a.publish_at).getTime() > Date.now())
    .sort((x, y) => new Date(x.publish_at).getTime() - new Date(y.publish_at).getTime());
  const scheduledIds = new Set(scheduled.map((a) => a.id));
  const sent = history.filter((a) => !scheduledIds.has(a.id));

  const rowProps = { confirmId, setConfirmId, remove, text, lang };
  return (
    <>
      <div className="rounded-2xl border border-border bg-card p-4 text-card-foreground">
        <p className="mb-2 text-sm font-semibold text-muted-foreground">{text("annScheduledList")}</p>
        {scheduled.length === 0 ? (
          <p className="text-sm text-muted-foreground">{text("annScheduledNone")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {scheduled.map((a) => <AnnouncementRow key={a.id} a={a} {...rowProps} />)}
          </ul>
        )}
      </div>
      <div className="rounded-2xl border border-border bg-card p-4 text-card-foreground">
        <p className="mb-2 text-sm font-semibold text-muted-foreground">{text("annHistory")}</p>
        {sent.length === 0 ? (
          <p className="text-sm text-muted-foreground">{text("annNone")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {sent.map((a) => <AnnouncementRow key={a.id} a={a} {...rowProps} />)}
          </ul>
        )}
      </div>
    </>
  );
}
