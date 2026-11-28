/**
 * @file ScorePanel.tsx
 * @description The points scanner of `/manage` (festival schemas 21–22): the whole screen of a
 * score team member (and an admin viewing as one), the Points tab of an admin. First "Where
 * are you scoring?": a room of the published schedule (score-classes.ts) or a special event —
 * every event for an admin, a score-allowed one (schema 32) for the score team. A room has no
 * class to pick: a scan is for the room's class whose start is
 * within 20 minutes of the scan (`openClass`); with none, the room says there are no points to
 * award now (and when the next class opens) and the scanner hides. Every scanned wristband or
 * pass (or a typed band or desk code) goes into the scan queue (use-score-queue) with its scan
 * time, and the project decides: the class's points once per person, only around its start,
 * never in two rooms at the same time, an event's points once. The answer shows big (who, how
 * many points, or why not), the latest scans under the camera. The chosen room stays on the
 * phone with the session. No attendee list is loaded here. Admins also get the points
 * settings (ScoreSettings).
 * Export-safe.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type SyntheticEvent } from "react";
import { ChevronLeft, ChevronRight, Clock, QrCode, Swords, Trophy } from "lucide-react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { loadManageChoice, saveManageChoice } from "@/lib/public/manage-sync";
import type { OrganizerApi, PointsEvent, ScoreSetup } from "@/lib/public/organizer-api";
import { parsePassScan, PASS_QR_PREFIX } from "@/lib/public/pass-qr";
import { scheduleFromSections } from "@/lib/public/schedule";
import { nextClass, openClass, scoreRooms, scoreTimeZone, scoreWindow, type ScoreClassOption, type ScoreRoom } from "@/lib/public/score-classes";
import { parseWristbandScan } from "@/lib/public/wristband-id";
import type { Page } from "@/types";
import { ErrorNotice } from "./ErrorNotice";
import { QrScannerView } from "./QrScannerView";
import { ScoreSettings } from "./ScoreSettings";
import { TeamPointsPanel } from "./TeamPointsPanel";
import { ghostButton, inputClass, primaryButton, useManageText, type ManageText } from "./manage-ui";
import type { ManageDevice } from "./use-manage-data";
import { useScoreQueue, type ScoreEntry } from "./use-score-queue";

/** The same code at the same place again within this long is the camera seeing it twice, not a new scan. */
const SAME_SCAN_MS = 10_000;

/** How often the room's class is looked at again (its scanning time opens and closes on its own). */
const CLOCK_MS = 15_000;

/** What the phone keeps: the room (its class follows the clock) or the event. */
type SavedPlace = { kind: "room"; roomId: string } | { kind: "event"; eventId: string };
type Place = { kind: "room"; room: ScoreRoom } | { kind: "event"; event: PointsEvent };

function savedPlace(value: unknown): SavedPlace | null {
  const v = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  // A class kept before schema 22 keeps its room.
  if ((v.kind === "room" || v.kind === "class") && typeof v.roomId === "string") return { kind: "room", roomId: v.roomId };
  if (v.kind === "event" && typeof v.eventId === "string") return { kind: "event", eventId: v.eventId };
  return null;
}

/** A wristband (its id) or a pass (its desk code) from a scan or a typed box; null for anything else. */
export function scoreCode(raw: string, typed: boolean): string | null {
  const band = parseWristbandScan(raw);
  if (band) return band.id;
  return parsePassScan(raw) ?? (typed ? parsePassScan(PASS_QR_PREFIX + raw) : null);
}

/** Re-render every few seconds (which class is open now). */
function useClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, CLOCK_MS);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return now;
}

const TONES = {
  good: "border-green-600 bg-green-50 text-green-900",
  warn: "border-amber-500 bg-amber-50 text-amber-900",
  bad: "border-red-500 bg-red-50 text-red-900",
  wait: "border-border bg-card text-card-foreground",
} as const;

/** How one scan reads: its colour, the line in big, and what comes under it. */
function entryLines(entry: ScoreEntry, text: ManageText): { tone: keyof typeof TONES; title: string; detail: string } {
  const { answer, op } = entry;
  if (entry.error !== undefined) return { tone: "bad", title: text("scoreFailed"), detail: op.code };
  if (!answer) return { tone: "wait", title: op.code, detail: text("scoreSending") };
  const name = answer.name ?? op.code;
  const total = answer.total === undefined ? "" : text("scoreTotal", { total: answer.total });
  switch (answer.status) {
    case "scored":
      return { tone: "good", title: text("scoreScored", { points: answer.points ?? 0, name }), detail: total };
    case "already":
      return { tone: "warn", title: text("scoreAlready", { name }), detail: total };
    case "busy":
      return { tone: "bad", title: text("scoreBusy", { name, room: answer.room ?? "" }), detail: answer.reason ?? "" };
    case "closed":
      return { tone: "warn", title: text("scoreClosed", { name }), detail: op.kind === "class" ? op.cls.title : "" };
    case "blocked":
      return { tone: "bad", title: text("scoreBlocked"), detail: op.code };
    default:
      return { tone: "bad", title: text("scoreUnknown"), detail: op.code };
  }
}

function ScanLine({ entry, big = false }: { entry: ScoreEntry; big?: boolean }) {
  const text = useManageText();
  const { tone, title, detail } = entryLines(entry, text);
  return (
    <div className={`rounded-2xl border-2 ${TONES[tone]} ${big ? "p-4" : "px-3 py-2"}`} role={big ? "status" : undefined} data-testid={big ? "score-result" : undefined}>
      <p className={big ? "text-xl font-black" : "text-sm font-semibold"}>{title}</p>
      {detail && <p className={big ? "mt-1 text-base" : "text-sm opacity-80"}>{detail}</p>}
      {big && entry.error !== undefined && <ErrorNotice error={entry.error} className="mt-1 text-sm" />}
    </div>
  );
}

const choiceButton = "flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left text-card-foreground";

export function ScorePanel({ api, page, device, admin }: { api: OrganizerApi; page: Partial<Page>; device: ManageDevice; admin: boolean }) {
  const text = useManageText();
  const lang = usePublicLanguageCode();
  const now = useClock();
  const timeZone = useMemo(() => scoreTimeZone(page.app_timezone), [page.app_timezone]);
  const partyArrive = text("scoreArrival");
  const partyClose = text("scoreClosing");
  const rooms = useMemo(
    () => scoreRooms(page.sections, { timeZone, language: lang, partyLabels: { arrive: partyArrive, close: partyClose } }),
    [page.sections, timeZone, lang, partyArrive, partyClose],
  );
  const teams = useMemo(
    () => scheduleFromSections(page.sections, { teams: true, mySchedule: false, timeZone, language: lang }).teams,
    [page.sections, timeZone, lang],
  );
  const queue = useScoreQueue(api, device);

  const [setup, setSetup] = useState<ScoreSetup | null>(null);
  const [setupError, setSetupError] = useState<unknown>(null);
  const reloadSetup = useCallback(async () => {
    try {
      setSetup(await api.scoreSetup());
      setSetupError(null);
    } catch (err) {
      setSetupError(err);
    }
  }, [api]);
  useEffect(() => {
    void reloadSetup();
  }, [reloadSetup]);

  const [saved, setSaved] = useState<SavedPlace | null>(() => savedPlace(loadManageChoice(device.store, device.key, "score-place")));
  const choose = (next: SavedPlace | null) => {
    setSaved(next);
    saveManageChoice(device.store, device.key, "score-place", next);
  };
  const [browsingEvents, setBrowsingEvents] = useState(false);
  const [showingTeams, setShowingTeams] = useState(false);
  // "10:20" in the festival's time zone.
  const clock = useMemo(() => new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }), [lang, timeZone]);
  const when = (option: ScoreClassOption) => `${option.dayLabel} · ${clock.format(scoreWindow(option).opens)}`;

  // The events this role may give: an admin, every event; a scorer (incl. an admin viewing as
  // one) only the score-allowed ones. A real scorer's score_setup() is already scoped by the
  // backend, but an admin's "View as" runs it under the admin session, so filter here too.
  const events = useMemo(() => (setup?.events ?? []).filter((e) => admin || e.scoreAllowed === true), [setup, admin]);

  // The kept choice, found again (a room gone from the schedule, or an event this role may no longer give: none).
  const place = useMemo<Place | null>(() => {
    if (saved?.kind === "room") {
      const room = rooms.find((r) => r.id === saved.roomId);
      return room ? { kind: "room", room } : null;
    }
    if (saved?.kind === "event") {
      const event = events.find((e) => e.id === saved.eventId);
      return event ? { kind: "event", event } : null;
    }
    return null;
  }, [saved, rooms, events]);

  const [camera, setCamera] = useState(false);
  const [manual, setManual] = useState("");
  const [notCode, setNotCode] = useState(false);
  const last = useRef<{ code: string; at: number; place: string } | null>(null);
  const placeId = place?.kind === "room" ? `room:${place.room.id}` : place?.kind === "event" ? place.event.id : "";

  const submit = (raw: string, typed: boolean) => {
    if (!place) return;
    const code = scoreCode(raw, typed);
    setNotCode(code === null);
    if (!code) return;
    const at = Date.now();
    if (!typed && last.current && last.current.code === code && last.current.place === placeId && at - last.current.at < SAME_SCAN_MS) return;
    last.current = { code, at, place: placeId };
    if (place.kind === "room") {
      const { room } = place;
      // The class open at the moment of the scan (the screen may be a few seconds behind).
      const option = openClass(room.classes, at);
      if (!option) return;
      queue.scan({
        kind: "class",
        code,
        cls: { sessionRef: option.sessionRef, room: room.name, title: option.title, start: new Date(option.start).toISOString(), end: new Date(option.end).toISOString(), points: option.points, before: option.before, after: option.after },
      });
    } else {
      queue.scan({ kind: "event", code, eventId: place.event.id, eventName: place.event.name });
    }
  };

  const submitManual = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!manual.trim()) return;
    submit(manual, true);
    setManual("");
  };

  const backButton = (onClick: () => void) => (
    <button type="button" className={`${ghostButton} self-start`} onClick={onClick}>
      <ChevronLeft className="h-4 w-4" aria-hidden="true" /> {text("back")}
    </button>
  );

  // ── Scanning ──
  if (place) {
    const option = place.kind === "room" ? openClass(place.room.classes, now) : undefined;
    const upcoming = place.kind === "room" && !option ? nextClass(place.room.classes, now) : undefined;
    const latest = queue.entries.filter((e) => (e.op.kind === "class" ? place.kind === "room" && e.op.cls.room === place.room.name : place.kind === "event" && e.op.eventId === place.event.id));
    const [first, ...rest] = latest;
    // A session can override the festival's class points (e.g. a Chore Challenge worth 4).
    const perScan = place.kind === "room" ? (option?.points ?? setup?.classPoints) : place.event.points;
    const canScan = place.kind === "event" || option !== undefined;
    const roomName = place.kind === "room" ? place.room.name : "";
    // The big answer of the last scan (green when it scored). Shown over the bottom of the camera
    // while it is on — so the scanner stays on top for scanning a row of people yet the result
    // is always on screen — and in flow otherwise.
    const bigResult = notCode ? (
      <p className="rounded-2xl border-2 border-red-500 bg-red-50 p-4 text-lg font-bold text-red-900" role="status" data-testid="score-result">
        {text("scoreNotACode")}
      </p>
    ) : first ? (
      <ScanLine entry={first} big />
    ) : null;
    return (
      <div className="flex flex-col gap-4" data-testid="score-scanner">
        <div className="rounded-2xl border border-border bg-card p-4 text-card-foreground">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              {canScan ? (
                <p className="text-sm font-semibold text-muted-foreground">{place.kind === "room" ? place.room.name : text("scoreSpecialEvent")}</p>
              ) : (
                <p className="text-lg font-bold leading-snug">{roomName}</p>
              )}
              {place.kind === "event" && <p className="text-lg font-bold leading-snug">{place.event.name}</p>}
              {option && (
                <>
                  <p className="text-lg font-bold leading-snug">{option.title}</p>
                  <p className="text-sm text-muted-foreground">{option.time}</p>
                </>
              )}
            </div>
            <button
              type="button"
              className={ghostButton}
              onClick={() => {
                choose(null);
                setBrowsingEvents(place.kind === "event");
              }}
            >
              {text("scoreChange")}
            </button>
          </div>
          {canScan && (
            <p className="mt-2 text-sm">
              {perScan !== undefined && <span className="font-semibold">{text("scorePerScan", { points: perScan })} · </span>}
              {option
                ? text("scoreWindow", { from: clock.format(scoreWindow(option).opens), to: clock.format(scoreWindow(option).closes) })
                : text("scoreOncePerEvent")}
            </p>
          )}
        </div>
        {!canScan && (
          <div className="rounded-2xl border-2 border-amber-500 bg-amber-50 p-4 text-amber-900" role="status" data-testid="score-room-closed">
            <p className="flex items-center gap-2 text-lg font-bold">
              <Clock className="h-5 w-5 shrink-0" aria-hidden="true" /> {text("scoreRoomClosed")}
            </p>
            {upcoming && <p className="mt-1 text-base">{text("scoreNextClass", { title: upcoming.title, when: when(upcoming) })}</p>}
          </div>
        )}
        {queue.pending > 0 && (
          <p className={`text-sm ${queue.offline ? "font-semibold text-amber-800" : "text-muted-foreground"}`} role="status">
            {text(queue.offline ? "syncWaiting" : "syncSending", { n: queue.pending })}
          </p>
        )}
        {canScan && (
          <>
            {camera ? (
              <div className="relative">
                <QrScannerView
                  onScan={(raw) => {
                    submit(raw, false);
                  }}
                  className="aspect-square w-full"
                />
                {bigResult && <div className="absolute inset-x-2 bottom-2 rounded-2xl shadow-lg">{bigResult}</div>}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setCamera(true);
                }}
                className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border bg-card text-card-foreground"
              >
                <QrCode className="h-12 w-12" aria-hidden="true" />
                <span className="text-base font-semibold">{text("startCamera")}</span>
              </button>
            )}
            <form onSubmit={submitManual} className="flex gap-2">
              <input
                value={manual}
                onChange={(e) => {
                  setManual(e.target.value);
                }}
                placeholder={text("scoreManual")}
                aria-label={text("scoreManual")}
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                className={inputClass}
              />
              <button type="submit" className={primaryButton} disabled={!manual.trim()}>
                {text("lookUp")}
              </button>
            </form>
          </>
        )}
        {!(canScan && camera) && bigResult}
        {rest.length > 0 && (
          <section aria-label={text("scoreRecent")} className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold text-muted-foreground">{text("scoreRecent")}</h2>
            {rest.map((entry) => (
              <ScanLine key={entry.op.id} entry={entry} />
            ))}
          </section>
        )}
      </div>
    );
  }

  // ── Special events (admins; the score team for score-allowed ones) ──
  if (browsingEvents) {
    return (
      <div className="flex flex-col gap-3">
        {backButton(() => {
          setBrowsingEvents(false);
        })}
        <h2 className="text-lg font-bold">{text("scorePickEvent")}</h2>
        {events.length === 0 && <p className="text-sm text-muted-foreground">{text("scoreNoEvents")}</p>}
        {events.map((ev) => (
          <button
            key={ev.id}
            type="button"
            className={choiceButton}
            onClick={() => {
              choose({ kind: "event", eventId: ev.id });
              setBrowsingEvents(false);
            }}
          >
            <span className="min-w-0 flex-1 font-semibold">{ev.name}</span>
            <span className="font-semibold">+{ev.points}</span>
          </button>
        ))}
      </div>
    );
  }

  // ── Team points (admins) ──
  if (showingTeams && admin) {
    return (
      <TeamPointsPanel
        api={api}
        teams={teams}
        onBack={() => {
          setShowingTeams(false);
        }}
      />
    );
  }

  // ── Where are you scoring? ──
  return (
    <div className="flex flex-col gap-3" data-testid="score-places">
      <h2 className="text-lg font-bold">{text("scoreWhere")}</h2>
      {setupError !== null && <ErrorNotice error={setupError} className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700" />}
      {rooms.length === 0 && <p className="text-sm text-muted-foreground">{text("scoreNoRooms")}</p>}
      {rooms.map((room) => {
        const current = openClass(room.classes, now);
        const upcoming = current ? undefined : nextClass(room.classes, now);
        return (
          <button
            key={room.id}
            type="button"
            className={choiceButton}
            onClick={() => {
              choose({ kind: "room", roomId: room.id });
            }}
          >
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold">{room.name}</span>
              <span className="block truncate text-sm text-muted-foreground">
                {current
                  ? text("scoreNowIn", { title: current.title })
                  : upcoming
                    ? text("scoreNextClass", { title: upcoming.title, when: when(upcoming) })
                    : text("scoreRoomClosed")}
              </span>
            </span>
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        );
      })}
      {(admin || events.length > 0) && (
        <button
          type="button"
          className={choiceButton}
          onClick={() => {
            setBrowsingEvents(true);
          }}
        >
          <Swords className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold">{text("scoreSpecialEvent")}</span>
            <span className="block text-sm text-muted-foreground">{text("scoreSpecialEventHint")}</span>
          </span>
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      )}
      {admin && (
        <button
          type="button"
          className={choiceButton}
          onClick={() => {
            setShowingTeams(true);
          }}
        >
          <Trophy className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold">{text("scoreTeamPoints")}</span>
            <span className="block text-sm text-muted-foreground">{text("scoreTeamPointsHint")}</span>
          </span>
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      )}
      {admin && setup && <ScoreSettings api={api} setup={setup} onChanged={reloadSetup} />}
    </div>
  );
}
