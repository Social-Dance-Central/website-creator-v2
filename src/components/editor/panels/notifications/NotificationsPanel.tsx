/**
 * @file NotificationsPanel.tsx
 * @description The Notifications tab (app mode + Notifications plugin): the
 * organizer's announcement panel, ported from the original festival app's admin
 * page. The organizer signs in to the festival's own app backend with an emailed
 * code (same organizer list as the app's /manage screen), then sees how many
 * phones are subscribed, writes an announcement (title, message, optional link)
 * and sends it now or schedules it, and reads the history with delivery counts.
 * Announcements are rows in the festival project; "send now" also asks the
 * published app's server to push them straight away (otherwise its minute timer
 * does). Nothing here touches the editor's own database.
 */
import { useEffect, useMemo, useState, type SyntheticEvent } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { BellOff, Clock, LogOut, RefreshCw, Send, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/editor/shared/PanelSection";
import { PanelList } from "@/components/editor/shared/PanelList";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { isPushPublicKey } from "@/lib/public/app-config";
import {
  appBackendFromPage,
  createOrganizerApi,
  OrganizerApiError,
  type Announcement,
  type OrganizerApi,
  type OrganizerSession,
  type PushStats,
} from "@/lib/public/organizer-api";
import { useUIStore } from "@/store/ui-store";
import type { Page } from "@/types";

interface NotificationsPanelProps {
  page: Page;
  /** Test seam. */
  api?: OrganizerApi;
  /** Test seam: the published app's origin (default: from the canonical URL). */
  siteOrigin?: string | null;
}

/** The published app's origin from the site's canonical URL (null when unset or invalid). */
export function publishedOrigin(canonicalUrl: string | undefined | null): string | null {
  const value = (canonicalUrl ?? "").trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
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

export function NotificationsPanel({ page, api: apiProp, siteOrigin: siteOriginProp }: NotificationsPanelProps) {
  const { t } = useTranslation("editor");
  const backend = useMemo(() => appBackendFromPage(page), [page]);
  const hasPushKey = isPushPublicKey(page.app_push_public_key);
  const siteOrigin = siteOriginProp === undefined ? publishedOrigin(page.canonical_url) : siteOriginProp;
  const api = useMemo(() => {
    if (apiProp) return apiProp;
    if (!backend) return null;
    let host = backend.url;
    try {
      host = new URL(backend.url).host;
    } catch {
      /* keep */
    }
    return createOrganizerApi(backend, { storageKey: `sdc-organizer-session:${host}` });
  }, [apiProp, backend]);
  const [session, setSession] = useState<OrganizerSession | null>(null);
  useEffect(() => {
    if (!api) return;
    setSession(api.session);
    return api.onSession(setSession);
  }, [api]);

  if (!backend || !hasPushKey || !api) {
    return (
      <EmptyState
        icon={BellOff}
        title={t("Set up the app backend first")}
        description={t("Notifications need the festival's app backend and push keys: Admin → App backend. Then publish the site.")}
        action={
          <Button size="sm" onClick={() => { useUIStore.getState().setActiveTab("advanced"); }}>
            {t("Open Admin")}
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {session ? (
        <div className="flex items-center gap-2 text-[11.5px] text-chrome-ink-3">
          <span className="truncate">{t("Signed in as {{email}}", { email: session.email })}</span>
          <Button variant="secondary" size="sm" className="ml-auto" onClick={() => { void api.signOut(); }}>
            <LogOut className="mr-1 h-3.5 w-3.5" />
            {t("Sign out")}
          </Button>
        </div>
      ) : null}
      {!session ? (
        <OrganizerSignIn api={api} />
      ) : (
        <Workspace api={api} siteOrigin={siteOrigin} />
      )}
    </div>
  );
}

function OrganizerSignIn({ api }: { api: OrganizerApi }) {
  const { t } = useTranslation("editor");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (step === "email") {
        await api.requestCode(email);
        setStep("code");
      } else {
        await api.verifyCode(email, code);
      }
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => { void submit(e); }} className="space-y-3 rounded-chrome border border-chrome-line bg-chrome-surface-2 p-3">
      <div>
        <p className="text-[13px] font-bold text-chrome-ink">{t("Organizer sign-in")}</p>
        <p className="text-[11.5px] text-chrome-ink-3">
          {step === "email"
            ? t("Announcements are sent from the festival's app backend. Sign in with an organizer email: we'll email you a one-time code.")
            : t("Enter the code we sent to {{email}}.", { email: email.trim().toLowerCase() })}
        </p>
      </div>
      {step === "email" ? (
        <FieldRow label={t("Email")}>
          <Input type="email" inputMode="email" autoComplete="email" required value={email} onChange={(e) => { setEmail(e.target.value); }} />
        </FieldRow>
      ) : (
        <FieldRow label={t("Code")}>
          <Input inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={(e) => { setCode(e.target.value); }} className="tracking-[0.3em]" />
        </FieldRow>
      )}
      {error && <p role="alert" className="text-[11.5px] text-chrome-danger">{error}</p>}
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" disabled={busy}>
          {step === "email" ? t("Send code") : t("Sign in")}
        </Button>
        {step === "code" && (
          <Button type="button" size="sm" variant="secondary" onClick={() => { setStep("email"); }}>
            {t("Change email")}
          </Button>
        )}
      </div>
    </form>
  );
}

type DispatchResult = { ok: true; results: { id: string; sent: number; failed: number }[] } | { ok: false; error?: string };

/** Ask the published app's server to send due announcements now (organizer bearer). */
async function dispatchNow(api: OrganizerApi, siteOrigin: string): Promise<DispatchResult> {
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

function Workspace({ api, siteOrigin }: { api: OrganizerApi; siteOrigin: string | null }) {
  const { t, i18n } = useTranslation("editor");
  const [stats, setStats] = useState<PushStats | null>(null);
  const [history, setHistory] = useState<Announcement[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("");
  const [when, setWhen] = useState<"now" | "later">("now");
  const [at, setAt] = useState(() => toLocalInput(new Date(Date.now() + 60 * 60 * 1000)));
  const [sending, setSending] = useState(false);
  const [cleaning, setCleaning] = useState(false);

  const load = async () => {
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
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per signed-in api
  }, [api]);

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleString(i18n.language, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  const send = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim()) {
      toast.error(t("Enter a title."));
      return;
    }
    const scheduled = when === "later";
    const publishAt = scheduled ? new Date(at) : null;
    if (scheduled && (!publishAt || Number.isNaN(publishAt.getTime()) || publishAt.getTime() < Date.now() - 60_000)) {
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
      } else if (siteOrigin) {
        try {
          const result = await dispatchNow(api, siteOrigin);
          const sent = result.ok ? result.results.reduce((n, r) => n + r.sent, 0) : 0;
          const failed = result.ok ? result.results.reduce((n, r) => n + r.failed, 0) : 0;
          if (result.ok) toast.success(t("Sent to {{sent}} phones{{failed}}.", { sent, failed: failed ? t(" ({{count}} failed)", { count: failed }) : "" }));
          else toast.message(t("Saved. The app sends it within a minute."), { description: t("The app's server could not send right away: {{error}}", { error: result.error ?? "" }) });
        } catch {
          toast.message(t("Saved. The app sends it within a minute."), { description: t("The published app at {{origin}} didn't answer.", { origin: siteOrigin }) });
        }
      } else {
        toast.message(t("Saved. The app sends it within a minute."), { description: t("Set the site's canonical URL (Settings → SEO) so the editor can ask the app to send right away.") });
      }
      await load();
    } catch (err) {
      toast.error(describe(err));
    } finally {
      setSending(false);
    }
  };

  const clean = async () => {
    if (!siteOrigin) return;
    setCleaning(true);
    try {
      const token = await api.accessToken();
      const res = await fetch(`${siteOrigin}/api/v1/push/prune`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, credentials: "omit", signal: AbortSignal.timeout(60_000) });
      const result = (await res.json().catch(() => null)) as { ok?: boolean; removed?: number; remaining?: number | null } | null;
      if (!res.ok || !result?.ok) throw new Error(`HTTP ${String(res.status)}`);
      toast.success(result.removed ? t("Removed {{count}} stale subscriptions.", { count: result.removed }) : t("No stale subscriptions."));
      await load();
    } catch {
      toast.error(t("The published app at {{origin}} didn't answer.", { origin: siteOrigin }));
    } finally {
      setCleaning(false);
    }
  };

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

  return (
    <PanelList scope="notifications" toolbar={false}>
      <PanelGroup
        title={t("Subscribers")}
        icon={Users}
        summary={stats ? t("{{count}} phones", { count: stats.subscribers }) : "—"}
      >
        <div className="space-y-2">
          <p className="text-[24px] font-bold leading-none text-chrome-accent" aria-live="polite">{stats ? stats.subscribers : "—"}</p>
          <p className="text-[11.5px] text-chrome-ink-3">
            {stats && stats.stale > 0
              ? t("{{count}} of them failed the last two sends (app removed or data cleared). Clean them to keep the count accurate.", { count: stats.stale })
              : t("Phones that allowed notifications in the app. Subscriptions the push service rejects are dropped automatically.")}
          </p>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => { void load(); }}>
              <RefreshCw className="mr-1 h-3.5 w-3.5" />
              {t("Refresh")}
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={cleaning || !siteOrigin} onClick={() => { void clean(); }}>
              <Trash2 className="mr-1 h-3.5 w-3.5" />
              {cleaning ? t("Cleaning…") : t("Clean stale subscriptions")}
            </Button>
          </div>
          {loadError && <p role="alert" className="text-[11.5px] text-chrome-danger">{loadError}</p>}
        </div>
      </PanelGroup>

      <PanelGroup title={t("New announcement")} icon={Send} summary={when === "now" ? t("Send now") : t("Scheduled")}>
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
            onChange={(v) => { setWhen(v === "later" ? "later" : "now"); }}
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
          {!siteOrigin && (
            <p className="text-[11.5px] text-chrome-ink-3">
              {t("Set the site's canonical URL (Settings → SEO) so the editor can ask the app to send right away.")}
            </p>
          )}
        </form>
      </PanelGroup>

      <PanelGroup title={t("History")} icon={Clock} summary={history ? t("{{count}} announcements", { count: history.length }) : "—"}>
        {!history ? (
          <p className="text-[12px] text-chrome-ink-3">{t("Loading…")}</p>
        ) : history.length === 0 ? (
          <p className="text-[12px] text-chrome-ink-3">{t("No announcements sent yet.")}</p>
        ) : (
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
        )}
      </PanelGroup>
    </PanelList>
  );
}
