/**
 * @file PodiumReveal.tsx
 * @description A big-screen results ceremony. A full-screen stage shows the top three
 * teams on a podium — 2nd on the left, 1st (tallest) in the centre, 3rd on the right —
 * and reveals them one at a time, in the order 3rd → 2nd → 1st. The caller passes teams
 * that already carry their current points, so the reveal shows the true result even when
 * the in-app scoreboard is set to hide them.
 *
 * Two modes, by caller:
 *  - organizer "Big screen" button in TeamPointsPanel (/manage): `showControls` on, an
 *    `onClose` back to the panel; the presenter advances with the Reveal button, a click,
 *    or Space / →, and can Replay / go Fullscreen / Close.
 *  - the standalone public `/podium` page (PublicPodium): `showControls` off and
 *    `autoAdvanceMs` set — one click (or Space) plays the whole sequence with that pause
 *    between places, no buttons; a `backgroundImage` fills the stage; Close/Esc → home.
 *
 * Team names, colours, emblems and background art come from the published Schedule
 * section. Export-safe.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Maximize, Play, RotateCcw, X } from "lucide-react";
import { glow, teamColor } from "@/lib/public/festival-style";
import { scheduleImage } from "@/lib/public/schedule-images";
import { rankTeams, type PublicScheduleTeam } from "@/lib/public/schedule";
import { ghostButton, useManageText } from "./manage-ui";

/**
 * Ranks (1-based) in the order they are revealed: 3rd first, then 2nd, then the winner.
 * A rank missing from the podium (fewer than three teams) is dropped, keeping the rest of
 * the sequence. Change this one line to reveal in a different order.
 */
const REVEAL_ORDER = [3, 2, 1] as const;

/** Visual column per rank (1-based): 2nd left, 1st centre, 3rd right (CSS `order`). */
const COLUMN_ORDER: Record<number, number> = { 1: 2, 2: 1, 3: 3 };

/** Pedestal height per rank: the winner stands tallest. */
const PEDESTAL_H: Record<number, string> = { 1: "9rem", 2: "6.5rem", 3: "5rem" };

/** Medal ring colour per rank, layered under the team's own colour. */
const MEDAL: Record<number, string> = { 1: "#FFD54A", 2: "#D4DCE6", 3: "#D9915B" };

const READABLE_SHADOW = "0 2px 8px rgb(0 0 0 / 0.75)";

interface Slot {
  team: PublicScheduleTeam;
  rank: number;
}

function PodiumSlot({ slot, revealed, label }: { slot: Slot; revealed: boolean; label: string }) {
  const { team, rank } = slot;
  const color = teamColor(team);
  const medal = MEDAL[rank] ?? color;
  return (
    <li
      data-rank={rank}
      data-revealed={revealed}
      className="flex min-w-0 flex-col items-center justify-end"
      style={{ order: COLUMN_ORDER[rank] ?? rank }}
    >
      <div
        className={`flex flex-col items-center transition-all duration-700 ease-out ${
          revealed ? "translate-y-0 scale-100 opacity-100" : "pointer-events-none translate-y-10 scale-90 opacity-0"
        }`}
      >
        {/* The team card. */}
        <div
          className="@container relative flex w-[clamp(9rem,22vw,16rem)] flex-col items-center rounded-3xl border-[3px] px-4 pb-5 pt-7 text-center"
          style={{ borderColor: color, backgroundColor: "rgb(0 0 0 / 0.55)", boxShadow: glow(color, 28, 44) }}
        >
          <div className="absolute inset-0 overflow-hidden rounded-[22px]" aria-hidden>
            {team.background && (
              <img
                {...scheduleImage(team.background, "teamBackgroundSmall")}
                alt=""
                className="absolute inset-0 h-full w-full object-cover object-center opacity-70"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/55 to-black/85" />
          </div>
          {/* Medal / rank badge. */}
          <span
            className="absolute -top-6 left-1/2 z-10 flex h-12 w-12 -translate-x-1/2 items-center justify-center rounded-full text-xl font-black"
            style={{ backgroundColor: medal, color: "#1a1205", boxShadow: glow(medal, 10, 24) }}
          >
            {rank}
          </span>
          {team.emblem && <img {...scheduleImage(team.emblem, "emblem")} alt="" className="relative mt-1 h-16 w-auto" />}
          <span
            className="relative mt-2 w-full text-[clamp(14px,8cqw,26px)] font-bold uppercase leading-tight tracking-wide [overflow-wrap:anywhere]"
            style={{ color, fontFamily: "var(--font-heading)", textShadow: READABLE_SHADOW }}
          >
            {team.name || team.fullName}
          </span>
          <span
            className="relative mt-3 text-[clamp(28px,7vw,56px)] font-black leading-none text-white tabular-nums"
            style={{ textShadow: READABLE_SHADOW }}
          >
            {team.points}
          </span>
          <span className="relative mt-1 text-xs font-semibold uppercase tracking-widest text-white/75">{label}</span>
        </div>
        {/* Pedestal. */}
        <div
          className="mt-3 w-[clamp(9rem,22vw,16rem)] rounded-t-2xl border-x-2 border-t-2"
          style={{
            height: PEDESTAL_H[rank] ?? "4rem",
            borderColor: color,
            background: `linear-gradient(to bottom, ${color}33, ${color}0a)`,
          }}
          aria-hidden
        />
      </div>
    </li>
  );
}

export function PodiumReveal({
  teams,
  onClose,
  showControls = true,
  autoAdvanceMs,
  backgroundImage,
}: {
  /** Teams already carrying their current points (live totals merged in by the caller). */
  teams: readonly PublicScheduleTeam[];
  /** Back action for the /manage overlay; omitted on the standalone /podium page (Close → home). */
  onClose?: () => void;
  /** Show the title bar + Reveal/Replay/Fullscreen/Close buttons (organizer mode). Off = bare stage. */
  showControls?: boolean;
  /** When set, one click/Space plays the whole sequence with this pause (ms) between places. */
  autoAdvanceMs?: number;
  /** Full-stage background image (standalone page); falls back to a dark gradient. */
  backgroundImage?: string;
}) {
  const text = useManageText();
  const stageRef = useRef<HTMLDivElement>(null);
  const auto = typeof autoAdvanceMs === "number";

  // Ranked on the points the teams already carry; top three make the podium.
  const slots = useMemo<Slot[]>(
    () =>
      rankTeams([...teams])
        .slice(0, 3)
        .map((team, index) => ({ team, rank: index + 1 })),
    [teams],
  );

  // The present ranks, in reveal order (drops a rank that has no team).
  const sequence = useMemo(() => REVEAL_ORDER.filter((rank) => rank <= slots.length), [slots.length]);
  const [revealed, setRevealed] = useState(0);
  const done = revealed >= sequence.length;

  // Which ranks are shown now: the first `revealed` entries of the sequence.
  const shown = useMemo(() => new Set<number>(sequence.slice(0, revealed)), [sequence, revealed]);

  const timerRef = useRef<number | null>(null);
  const clearTimer = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };
  // Stop any pending auto-advance timer when the stage unmounts.
  useEffect(() => () => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
  }, []);

  const revealNext = useCallback(() => {
    setRevealed((n) => (n < sequence.length ? n + 1 : n));
  }, [sequence.length]);
  const replay = useCallback(() => {
    clearTimer();
    setRevealed(0);
  }, []);

  // Auto mode: play the whole sequence from the start, one place every `autoAdvanceMs`
  // (the first place shows at once). A fresh play restarts it, so a click replays.
  const play = useCallback(() => {
    if (!auto) return;
    clearTimer();
    let step = 0;
    const tick = () => {
      step += 1;
      setRevealed(step);
      if (step < sequence.length) timerRef.current = window.setTimeout(tick, autoAdvanceMs);
    };
    setRevealed(0);
    tick();
  }, [auto, autoAdvanceMs, sequence.length]);

  // A click/press on the stage: play the timed sequence (auto) or step one place (manual).
  const advance = auto ? play : done ? undefined : revealNext;

  const goFullscreen = useCallback(() => {
    const el = stageRef.current;
    // Absent in jsdom and some embedded webviews; a plain click still works there.
    if (el && typeof el.requestFullscreen === "function") void el.requestFullscreen().catch(() => undefined);
  }, []);
  const leave = useCallback(() => {
    if (typeof document !== "undefined" && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    // /manage overlay goes back to the panel; the standalone /podium page has nowhere
    // to return to, so Close/Esc just leaves for the home page.
    if (onClose) onClose();
    else if (typeof window !== "undefined") window.location.assign("/");
  }, [onClose]);

  // Try to fill the screen (the opening click is the needed user gesture).
  useEffect(() => {
    goFullscreen();
  }, [goFullscreen]);

  // Space / Enter / → play (auto) or reveal the next place (manual); Esc leaves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        leave();
        return;
      }
      if (e.key === " " || e.key === "Enter" || e.key === "ArrowRight") {
        e.preventDefault();
        if (auto) play();
        else revealNext();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [auto, leave, play, revealNext]);

  return (
    <div
      ref={stageRef}
      className={`fixed inset-0 z-[120] flex flex-col overflow-hidden text-white ${
        backgroundImage ? "bg-black" : "bg-[radial-gradient(ellipse_at_top,#1b1033_0%,#0a0718_55%,#05030d_100%)]"
      }`}
      data-testid="podium-reveal"
    >
      {backgroundImage && (
        <>
          <img src={backgroundImage} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover object-center" />
          {/* Keep the cards and podium readable over any image. */}
          <div className="absolute inset-0 bg-black/45" aria-hidden />
        </>
      )}

      <div className="relative z-10 flex min-h-0 flex-1 flex-col">
        {/* Controls (organizer mode only). */}
        {showControls && (
          <div className="flex items-center justify-between gap-2 p-4">
            <h1 className="text-lg font-black uppercase tracking-[0.3em] text-white/80 sm:text-2xl">{text("podiumTitle")}</h1>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={`${ghostButton} border-white/20 bg-white/5 text-white hover:bg-white/10`}
                onClick={goFullscreen}
              >
                <Maximize className="h-4 w-4" aria-hidden="true" /> {text("podiumFullscreen")}
              </button>
              <button
                type="button"
                className={`${ghostButton} border-white/20 bg-white/5 text-white hover:bg-white/10`}
                onClick={replay}
                disabled={revealed === 0}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" /> {text("podiumReplay")}
              </button>
              <button
                type="button"
                className={`${ghostButton} border-white/20 bg-white/5 text-white hover:bg-white/10`}
                onClick={leave}
                aria-label={text("podiumClose")}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* Stage: a click anywhere plays the reveal (keyboard: Space / →). */}
        <div
          data-testid="podium-stage"
          className={`flex min-h-0 flex-1 items-end justify-center px-4 pb-6 ${advance ? "cursor-pointer" : ""} ${showControls ? "" : "pt-10"}`}
          onClick={advance}
        >
          {slots.length === 0 ? (
            <p className="mb-24 text-xl font-semibold text-white/70">{text("podiumNoTeams")}</p>
          ) : (
            <ol className="flex w-full max-w-5xl items-end justify-center gap-3 sm:gap-6">
              {slots.map((slot) => (
                <PodiumSlot key={slot.team.id} slot={slot} revealed={shown.has(slot.rank)} label={text("tpTotalLabel")} />
              ))}
            </ol>
          )}
        </div>

        {/* Reveal button (organizer mode only; the public page uses click-to-play). */}
        {showControls && slots.length > 0 && (
          <div className="flex justify-center pb-10">
            {done ? (
              <button
                type="button"
                className="flex items-center gap-2 rounded-full border-2 border-white/25 bg-white/10 px-6 py-3 text-base font-bold uppercase tracking-widest hover:bg-white/15"
                onClick={replay}
              >
                <RotateCcw className="h-5 w-5" aria-hidden="true" /> {text("podiumReplay")}
              </button>
            ) : (
              <button
                type="button"
                className="flex items-center gap-2 rounded-full bg-white px-8 py-3 text-base font-black uppercase tracking-widest text-black shadow-lg hover:bg-white/90"
                onClick={revealNext}
              >
                <Play className="h-5 w-5" aria-hidden="true" /> {text("podiumReveal")}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
