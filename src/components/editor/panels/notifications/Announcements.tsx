/**
 * @file Announcements.tsx
 * @description The announcement composer of the Notifications tab (port of the
 * original festival app's admin notifications page), rendered as PanelGroups
 * inside NotificationsPanel once the Notifications plugin is on and the
 * organizer is signed in to the festival project: subscriber count with a
 * stale clean-up, a compose form (title, message, optional link; send now or
 * schedule) and the history with delivery counts. Announcements are rows in the
 * festival project; "send now" also asks the published app's server to push them
 * straight away, otherwise its minute timer does. That request carries the
 * organizer's festival-project access token, so it only goes to an https address
 * the organizer has confirmed for this project (see `useSendTarget`). Nothing
 * here touches the editor's own database.
 */
import { useCallback, useEffect, useReducer, useState, type SyntheticEvent } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { RefreshCw, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { OrganizerApiError, type Announcement, type OrganizerApi, type PushStats } from "@/lib/public/organizer-api";

const allowLocalDev = import.meta.env.DEV;

/**
 * The published app's origin from the site's canonical URL (null when unset or
 * invalid). Only `https:` qualifies (plain `http:` only for loopback in dev):
 * the organizer's access token is sent to this origin, never over plain http.
 */
export function publishedOrigin(canonicalUrl: string | undefined | null): string | null {
  const value = (canonicalUrl ?? "").trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "https:") return url.origin;
    const loopback = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    return allowLocalDev && url.protocol === "http:" && loopback ? url.origin : null;
  } catch {
    return null;
  }
}

/**
 * Where "Send now" / "Clean" may send the organizer's festival-project access token.
 * The page's canonical URL is editable by ANY page editor, so on its own it is not a
 * trusted destination, and the system records no published URL server-side. The trust
 * anchor is therefore the signed-in organizer: the first time (and whenever the
 * address changes) they confirm the exact https origin for this festival project; the
 * confirmation is kept in this browser, keyed by the project URL. An editor repointing
 * the canonical URL can make the editor ask again, but cannot make it send silently.
 */
export type SendTarget =
  | { status: "ready"; origin: string }
  | { status: "unset" }
  | { status: "insecure" }
  | { status: "unconfirmed"; origin: string; previous: string | null; confirm: () => void };

const TRUSTED_ORIGIN_KEY = "sdc-editor:app-origin:";

function readTrusted(backendUrl: string | undefined): string | null {
  if (!backendUrl) return null;
  try {
    return window.localStorage.getItem(TRUSTED_ORIGIN_KEY + backendUrl);
  } catch {
    return null;
  }
}

export function useSendTarget(backendUrl: string | undefined, canonicalUrl: string | undefined | null): SendTarget {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const candidate = publishedOrigin(canonicalUrl);
  const confirm = useCallback(() => {
    if (!backendUrl || !candidate) return;
    try {
      window.localStorage.setItem(TRUSTED_ORIGIN_KEY + backendUrl, candidate);
    } catch {
      // Storage unavailable: the choice cannot be remembered, nothing is sent.
    }
    refresh();
  }, [backendUrl, candidate]);
  if (!(canonicalUrl ?? "").trim()) return { status: "unset" };
  if (!candidate) return { status: "insecure" };
  const trusted = readTrusted(backendUrl);
  if (trusted === candidate) return { status: "ready", origin: candidate };
  return { status: "unconfirmed", origin: candidate, previous: trusted, confirm };
}

/** Never put the bearer token on a request to anything but a vetted https origin. */
function assertSafeOrigin(siteOrigin: string): void {
  if (publishedOrigin(siteOrigin) !== siteOrigin) throw new Error("Refusing to send the organizer sign-in to an untrusted address.");
}

/** Why the editor can't ask the app to send right away (nothing when it can). */
function SendTargetNotice({ target }: { target: SendTarget }) {
  const { t } = useTranslation("editor");
  if (target.status === "ready") return null;
  if (target.status === "unset") {
    return <p className="text-[11.5px] text-chrome-ink-3">{t("Set the site's canonical URL (Settings → SEO) so the editor can ask the app to send right away.")}</p>;
  }
  if (target.status === "insecure") {
    return <p role="alert" className="text-[11.5px] text-chrome-danger">{t("The site's canonical URL must be an https address before the editor can ask the app to send right away. Your sign-in is never sent over plain http.")}</p>;
  }
  return (
    <div role="alert" className="space-y-1.5 rounded-chrome border border-chrome-warn bg-chrome-warn-bg p-2 text-[11.5px] text-chrome-ink">
      <p>
        {target.previous
          ? t("The app's address changed from {{previous}} to {{origin}}. Your organizer sign-in is sent to this address when you send now or clean. Confirm only if it is your published app.", { previous: target.previous, origin: target.origin })
          : t("To send right away, your organizer sign-in is sent to {{origin}}. Confirm only if this is your published app.", { origin: target.origin })}
      </p>
      <Button type="button" size="sm" variant="secondary" onClick={target.confirm}>
        {t("This is my app's address")}
      </Button>
    </div>
  );
}

function describe(error: unknown): string {
  if (error instanceof OrganizerApiError) return error.message;
  return error instanceof Error ? error.message : "Something went wrong.";
}

/** `datetime-local` value (local time) for a Date. */
function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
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
    signal: AbortSignal.timeout(60_000),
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
  const reload = async () => {
    if (!api) return;
    setLoadError(null);
    try {
      const [s, h] = await Promise.all([api.pushStats(), api.listAnnouncements()]);
      setStats(s);
      setHistory(h);
    } catch (err) {
      setLoadError(describe(err));
    }
  };
  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per client
  }, [api]);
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
      const res = await fetch(`${siteOrigin}/api/v1/push/prune`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, credentials: "omit", signal: AbortSignal.timeout(60_000) });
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
      <p className="text-[11.5px] text-chrome-ink-3">
        {stats && stats.stale > 0
          ? t("{{count}} of them failed the last two sends (app removed or data cleared). Clean them to keep the count accurate.", { count: stats.stale })
          : t("Phones that allowed notifications in the app. Subscriptions the push service rejects are dropped automatically.")}
      </p>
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
      {loadError && <p role="alert" className="text-[11.5px] text-chrome-danger">{loadError}</p>}
    </div>
  );
}

export function Compose({ api, state, target, when, onWhenChange }: { api: OrganizerApi; state: AnnouncementsState; target: SendTarget; when: "now" | "later"; onWhenChange: (when: "now" | "later") => void }) {
  const { t, i18n } = useTranslation("editor");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("");
  const [at, setAt] = useState(() => toLocalInput(new Date(Date.now() + 60 * 60 * 1000)));
  const [sending, setSending] = useState(false);
  const formatDate = (iso: string) => new Date(iso).toLocaleString(i18n.language, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  const send = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim()) {
      toast.error(t("Enter a title."));
      return;
    }
    const publishAt = when === "later" ? new Date(at) : null;
    if (when === "later" && (!publishAt || Number.isNaN(publishAt.getTime()) || publishAt.getTime() < Date.now() - 60_000)) {
      toast.error(t("Pick a time in the future."));
      return;
    }
    setSending(true);
    try {
      await api.createAnnouncement({ title, body, url, publish_at: publishAt ? publishAt.toISOString() : undefined });
      setTitle("");
      setBody("");
      setUrl("");
      if (publishAt) {
        toast.success(t("Scheduled for {{time}}. The app sends it then.", { time: formatDate(publishAt.toISOString()) }));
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
        toast.message(t("Saved. The app sends it within a minute."), {
          description: target.status === "unset"
            ? t("Set the site's canonical URL (Settings → SEO) so the editor can ask the app to send right away.")
            : target.status === "insecure"
              ? t("The site's canonical URL must be an https address before the editor can ask the app to send right away. Your sign-in is never sent over plain http.")
              : t("Confirm the app's address in this panel so the editor can ask the app to send right away."),
        });
      }
      await state.reload();
    } catch (err) {
      toast.error(describe(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={(e) => { void send(e); }} className="space-y-3">
      <FieldRow label={t("Title")}>
        <Input value={title} maxLength={200} onChange={(e) => { setTitle(e.target.value); }} placeholder={t("Doors open at 8")} />
      </FieldRow>
      <FieldRow label={t("Message")}>
        <Textarea value={body} rows={4} maxLength={4000} onChange={(e) => { setBody(e.target.value); }} placeholder={t("What attendees should know")} aria-label={t("Message")} />
      </FieldRow>
      <FieldRow label={t("Link (optional)")} help={t("Opens when the notification is tapped: a page of the app (/schedule) or an https link.")}>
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
        {sending ? t("Sending…") : when === "now" ? t("Send to all subscribers") : t("Schedule announcement")}
      </Button>
      {when === "now" && <SendTargetNotice target={target} />}
    </form>
  );
}

export function History({ api, state }: { api: OrganizerApi; state: AnnouncementsState }) {
  const { t, i18n } = useTranslation("editor");
  const { history, setHistory } = state;
  const formatDate = (iso: string) => new Date(iso).toLocaleString(i18n.language, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const remove = async (announcement: Announcement) => {
    try {
      await api.deleteAnnouncement(announcement.id);
      setHistory((h) => (h ? h.filter((a) => a.id !== announcement.id) : h));
    } catch (err) {
      toast.error(describe(err));
    }
  };
  const status = (a: Announcement): string => {
    const delivery = a.announcement_deliveries?.[0];
    if (a.sent_at && delivery) {
      return t("Sent {{time}} · {{sent}} delivered · {{failed}} failed", { time: formatDate(a.sent_at), sent: delivery.sent, failed: delivery.failed });
    }
    if (a.sent_at) return t("Sending… {{time}}", { time: formatDate(a.sent_at) });
    if (new Date(a.publish_at).getTime() > Date.now()) return t("Scheduled for {{time}}", { time: formatDate(a.publish_at) });
    return t("Waiting for the app to send it (within a minute).");
  };
  if (!history) return <p className="text-[12px] text-chrome-ink-3">{t("Loading…")}</p>;
  if (history.length === 0) return <p className="text-[12px] text-chrome-ink-3">{t("No announcements sent yet.")}</p>;
  return (
    <ul className="space-y-2">
      {history.map((a) => {
        const scheduled = !a.sent_at && new Date(a.publish_at).getTime() > Date.now();
        return (
          <li key={a.id} className="rounded-chrome border border-chrome-line bg-chrome-surface-2 p-2.5">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12.5px] font-bold text-chrome-ink">{a.title}</p>
                {a.body && <p className="line-clamp-3 whitespace-pre-line text-[11.5px] text-chrome-ink-2">{a.body}</p>}
                <p className="mt-1 text-[11px] text-chrome-ink-3">{status(a)}</p>
              </div>
              {scheduled && (
                <Button type="button" size="sm" variant="ghost" aria-label={t("Delete “{{title}}”", { title: a.title })} onClick={() => { void remove(a); }}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
