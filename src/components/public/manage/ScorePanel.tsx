/**
 * @file ScorePanel.tsx
 * @description The points scanner of `/manage` (festival schema 21): the whole screen of a
 * score team member (and an admin viewing as one), the Points tab of an admin. First "Where
 * are you scoring?": a room of the published schedule (score-classes.ts), then its class
 * (today's, the one on now marked), or, for admins only, a special event. Then every scanned
 * wristband or pass (or a typed band or desk code) goes into the scan queue (use-score-queue)
 * and the project decides: the class's points once per person, never in two rooms at the same
 * time, an event's points once. The answer shows big (who, how many points, or why not), the
 * latest scans under the camera. The chosen room stays on the phone with the session. No
 * attendee list is loaded here. Admins also get the points settings (ScoreSettings).
 * Export-safe.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type SyntheticEvent } from "react";
import { ChevronLeft, ChevronRight, QrCode, Swords } from "lucide-react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { loadManageChoice, saveManageChoice } from "@/lib/public/manage-sync";
import type { OrganizerApi, PointsEvent, ScoreSetup } from "@/lib/public/organizer-api";
import { parsePassScan, PASS_QR_PREFIX } from "@/lib/public/pass-qr";
import { classesForToday, currentClass, scoreRooms, scoreTimeZone, type ScoreClassOption, type ScoreRoom } from "@/lib/public/score-classes";
import { parseWristbandScan } from "@/lib/public/wristband-id";
import type { Page } from "@/types";
import { ErrorNotice } from "./ErrorNotice";
import { QrScannerView } from "./QrScannerView";
import { ScoreSettings } from "./ScoreSettings";
import { ghostButton, inputClass, primaryButton, useManageText, type ManageText } from "./manage-ui";
import type { ManageDevice } from "./use-manage-data";
import { useScoreQueue, type ScoreEntry } from "./use-score-queue";

/** The same code at the same place again within this long is the camera seeing it twice, not a new scan. */
const SAME_SCAN_MS = 10_000;

/** What the phone keeps: the class (by its ref, found again in the schedule) or the event. */
type SavedPlace = { kind: "class"; roomId: string; sessionRef: string } | { kind: "event"; eventId: string };
type Place = { kind: "class"; room: ScoreRoom; option: ScoreClassOption } | { kind: "event"; event: PointsEvent };
type Browsing = { kind: "room"; roomId: string } | { kind: "events" } | null;

function savedPlace(value: unknown): SavedPlace | null {
  const v = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  if (v.kind === "class" && typeof v.roomId === "string" && typeof v.sessionRef === "string") return { kind: "class", roomId: v.roomId, sessionRef: v.sessionRef };
  if (v.kind === "event" && typeof v.eventId === "string") return { kind: "event", eventId: v.eventId };
  return null;
}

/** A wristband (its id) or a pass (its desk code) from a scan or a typed box; null for anything else. */
export function scoreCode(raw: string, typed: boolean): string | null {
  const band = parseWristbandScan(raw);
  if (band) return band.id;
  return parsePassScan(raw) ?? (typed ? parsePassScan(PASS_QR_PREFIX + raw) : null);
}

/** Re-render every minute (what is on "now"). */
function useMinuteClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 60_000);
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
  const now = useMinuteClock();
  const timeZone = useMemo(() => scoreTimeZone(page.app_timezone), [page.app_timezone]);
  const rooms = useMemo(() => scoreRooms(page.sections, { timeZone, language: lang }), [page.sections, timeZone, lang]);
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
  const [browsing, setBrowsing] = useState<Browsing>(null);

  // The kept choice, found again (a class gone from the schedule, or an event for an admin viewing as score: none).
  const place = useMemo<Place | null>(() => {
    if (saved?.kind === "class") {
      const room = rooms.find((r) => r.id === saved.roomId);
      const option = room?.classes.find((c) => c.sessionRef === saved.sessionRef);
      return room && option ? { kind: "class", room, option } : null;
    }
    if (saved?.kind === "event" && admin) {
      const event = setup?.events.find((e) => e.id === saved.eventId);
      return event ? { kind: "event", event } : null;
    }
    return null;
  }, [saved, rooms, setup, admin]);

  const [camera, setCamera] = useState(false);
  const [manual, setManual] = useState("");
  const [notCode, setNotCode] = useState(false);
  const last = useRef<{ code: string; at: number; place: string } | null>(null);
  const placeId = place?.kind === "class" ? place.option.sessionRef : place?.kind === "event" ? place.event.id : "";

  const submit = (raw: string, typed: boolean) => {
    if (!place) return;
    const code = scoreCode(raw, typed);
    setNotCode(code === null);
    if (!code) return;
    const at = Date.now();
    if (!typed && last.current && last.current.code === code && last.current.place === placeId && at - last.current.at < SAME_SCAN_MS) return;
    last.current = { code, at, place: placeId };
    if (place.kind === "class") {
      const { option, room } = place;
      queue.scan({
        kind: "class",
        code,
        cls: { sessionRef: option.sessionRef, room: room.name, title: option.title, start: new Date(option.start).toISOString(), end: new Date(option.end).toISOString() },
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
    const latest = queue.entries.filter((e) => (e.op.kind === "class" ? e.op.cls.sessionRef : e.op.eventId) === placeId);
    const [first, ...rest] = latest;
    const perScan = place.kind === "class" ? setup?.classPoints : place.event.points;
    return (
      <div className="flex flex-col gap-4" data-testid="score-scanner">
        <div className="rounded-2xl border border-border bg-card p-4 text-card-foreground">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-muted-foreground">{place.kind === "class" ? place.room.name : text("scoreSpecialEvent")}</p>
              <p className="text-lg font-bold leading-snug">{place.kind === "class" ? place.option.title : place.event.name}</p>
              {place.kind === "class" && (
                <p className="text-sm text-muted-foreground">
                  {place.option.dayLabel} · {place.option.time}
                </p>
              )}
            </div>
            <button
              type="button"
              className={ghostButton}
              onClick={() => {
                choose(null);
                setBrowsing(place.kind === "class" ? { kind: "room", roomId: place.room.id } : { kind: "events" });
              }}
            >
              {text("scoreChange")}
            </button>
          </div>
          <p className="mt-2 text-sm">
            {perScan !== undefined && <span className="font-semibold">{text("scorePerScan", { points: perScan })} · </span>}
            {text(place.kind === "class" ? "scoreOncePerClass" : "scoreOncePerEvent")}
          </p>
        </div>
        {queue.pending > 0 && (
          <p className={`text-sm ${queue.offline ? "font-semibold text-amber-800" : "text-muted-foreground"}`} role="status">
            {text(queue.offline ? "syncWaiting" : "syncSending", { n: queue.pending })}
          </p>
        )}
        {notCode ? (
          <p className="rounded-2xl border-2 border-red-500 bg-red-50 p-4 text-lg font-bold text-red-900" role="status" data-testid="score-result">
            {text("scoreNotACode")}
          </p>
        ) : (
          first && <ScanLine entry={first} big />
        )}
        {camera ? (
          <QrScannerView
            onScan={(raw) => {
              submit(raw, false);
            }}
            className="aspect-square w-full"
          />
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

  // ── A room's classes ──
  if (browsing?.kind === "room") {
    const room = rooms.find((r) => r.id === browsing.roomId);
    if (room) {
      const { classes, today } = classesForToday(room, now, timeZone);
      const onNow = currentClass(classes, now);
      return (
        <div className="flex flex-col gap-3">
          {backButton(() => {
            setBrowsing(null);
          })}
          <h2 className="text-lg font-bold">{room.name} · {text("scorePickClass")}</h2>
          {!today && <p className="text-sm text-muted-foreground">{text("scoreEveryDay")}</p>}
          {classes.map((option) => (
            <button
              key={option.sessionRef}
              type="button"
              className={`${choiceButton} ${option === onNow ? "border-2 border-primary" : ""}`}
              onClick={() => {
                choose({ kind: "class", roomId: room.id, sessionRef: option.sessionRef });
                setBrowsing(null);
              }}
            >
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{option.title}</span>
                <span className="block text-sm text-muted-foreground">
                  {today ? option.time : `${option.dayLabel} · ${option.time}`}
                </span>
              </span>
              {option === onNow && <span className="rounded-full bg-primary px-2.5 py-1 text-sm font-semibold text-primary-foreground">{text("scoreNow")}</span>}
            </button>
          ))}
        </div>
      );
    }
  }

  // ── Special events (admins) ──
  if (browsing?.kind === "events" && admin) {
    const events = setup?.events ?? [];
    return (
      <div className="flex flex-col gap-3">
        {backButton(() => {
          setBrowsing(null);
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
              setBrowsing(null);
            }}
          >
            <span className="min-w-0 flex-1 font-semibold">{ev.name}</span>
            <span className="font-semibold">+{ev.points}</span>
          </button>
        ))}
      </div>
    );
  }

  // ── Where are you scoring? ──
  return (
    <div className="flex flex-col gap-3" data-testid="score-places">
      <h2 className="text-lg font-bold">{text("scoreWhere")}</h2>
      {setupError !== null && <ErrorNotice error={setupError} className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700" />}
      {rooms.length === 0 && <p className="text-sm text-muted-foreground">{text("scoreNoRooms")}</p>}
      {rooms.map((room) => {
        const current = currentClass(room.classes, now);
        return (
          <button
            key={room.id}
            type="button"
            className={choiceButton}
            onClick={() => {
              setBrowsing({ kind: "room", roomId: room.id });
            }}
          >
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold">{room.name}</span>
              {current && <span className="block truncate text-sm text-muted-foreground">{text("scoreNowIn", { title: current.title })}</span>}
            </span>
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        );
      })}
      {admin && (
        <button
          type="button"
          className={choiceButton}
          onClick={() => {
            setBrowsing({ kind: "events" });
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
      {admin && setup && <ScoreSettings api={api} setup={setup} onChanged={reloadSetup} />}
    </div>
  );
}
