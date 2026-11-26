/**
 * @file TeamPointsPanel.tsx
 * @description Admins add points to a team's scoreboard from `/manage` (festival schema 27):
 * pick a team (from the published Schedule section), tap a quick button or type an amount and
 * an optional reason, and the live scoreboard (schema 1 `live_scores`, which the published
 * server.js serves at `/api/live-scores`) changes within a minute. Admins also manage the
 * quick buttons (`team_points_presets`). Team names and colours come from the schedule; the
 * current total from `team_points_setup()`. The editor no longer publishes team scores — the
 * app owns them. Export-safe.
 */
import { useCallback, useEffect, useMemo, useState, type SyntheticEvent } from "react";
import { ChevronLeft, ChevronRight, Plus, Trash2, Tv } from "lucide-react";
import { POINTS_AWARD_MAX, type OrganizerApi, type TeamPointsSetup, type TeamPreset, type TeamScoreResult } from "@/lib/public/organizer-api";
import type { PublicScheduleTeam } from "@/lib/public/schedule";
import { ErrorNotice } from "./ErrorNotice";
import { PodiumReveal } from "./PodiumReveal";
import { ghostButton, inputClass, primaryButton, useManageText, type ManageText } from "./manage-ui";

const numberInput = inputClass.replace("w-full", "w-24 shrink-0");
const choiceButton = "flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left text-card-foreground";

/** "+2" for a positive amount, "-3" for a negative one. */
function signed(points: number): string {
  return points > 0 ? `+${String(points)}` : String(points);
}

const colorDot = (color: string | undefined) => (
  <span className="h-4 w-4 shrink-0 rounded-full" style={{ backgroundColor: color ?? "var(--accent)" }} aria-hidden="true" />
);

export function TeamPointsPanel({ api, teams, onBack }: { api: OrganizerApi; teams: readonly PublicScheduleTeam[]; onBack: () => void }) {
  const text = useManageText();
  const [setup, setSetup] = useState<TeamPointsSetup | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [podium, setPodium] = useState(false);

  const reload = useCallback(async () => {
    try {
      setSetup(await api.teamPointsSetup());
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [api]);
  useEffect(() => {
    void reload();
  }, [reload]);

  const totals = useMemo(() => new Map((setup?.teams ?? []).map((t) => [t.teamId, t.points])), [setup]);
  const selectedTeam = selected !== null ? teams.find((t) => t.id === selected) ?? null : null;

  if (selectedTeam) {
    return (
      <AddToTeam
        api={api}
        team={selectedTeam}
        presets={setup?.presets ?? []}
        total={totals.get(selectedTeam.id) ?? 0}
        onBack={() => {
          setSelected(null);
        }}
        onAdded={reload}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3" data-testid="team-points">
      {podium && (
        <PodiumReveal
          teams={teams.map((team) => ({ ...team, points: totals.get(team.id) ?? team.points }))}
          onClose={() => {
            setPodium(false);
          }}
        />
      )}
      <button type="button" className={`${ghostButton} self-start`} onClick={onBack}>
        <ChevronLeft className="h-4 w-4" aria-hidden="true" /> {text("back")}
      </button>
      <h2 className="text-lg font-bold">{text("tpPickTeam")}</h2>
      {error !== null && <ErrorNotice error={error} className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700" />}
      {teams.length > 0 && (
        <button
          type="button"
          className={choiceButton}
          onClick={() => {
            setPodium(true);
          }}
        >
          <Tv className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{text("tpBigScreen")}</span>
            <span className="block text-sm text-muted-foreground">{text("tpBigScreenHint")}</span>
          </span>
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      )}
      {teams.length === 0 && <p className="text-sm text-muted-foreground">{text("tpNoTeams")}</p>}
      {teams.map((team) => (
        <button
          key={team.id}
          type="button"
          className={choiceButton}
          onClick={() => {
            setSelected(team.id);
          }}
        >
          {colorDot(team.color)}
          <span className="min-w-0 flex-1 truncate font-semibold">{team.name || team.fullName}</span>
          <span className="font-semibold tabular-nums">{text("tpTotal", { total: totals.get(team.id) ?? 0 })}</span>
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      ))}
      {setup && <TeamPresets api={api} presets={setup.presets} onChanged={reload} text={text} />}
    </div>
  );
}

function AddToTeam({
  api,
  team,
  presets,
  total,
  onBack,
  onAdded,
}: {
  api: OrganizerApi;
  team: PublicScheduleTeam;
  presets: readonly TeamPreset[];
  total: number;
  onBack: () => void;
  onAdded: () => Promise<void>;
}) {
  const text = useManageText();
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<TeamScoreResult | null>(null);
  const name = team.name || team.fullName;

  const add = async (points: number, why: string | null) => {
    setBusy(true);
    setError(null);
    try {
      setResult(await api.adjustTeamScore(team.id, points, why, crypto.randomUUID()));
      await onAdded();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const submitCustom = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const n = Number(amount);
    if (!Number.isInteger(n) || n === 0) return;
    void add(n, reason.trim() || null).then(() => {
      setAmount("");
      setReason("");
    });
  };

  // The live total after any add this session, else the total the list loaded with.
  const current = result ? result.total : total;
  return (
    <div className="flex flex-col gap-3" data-testid="team-points-add">
      <button type="button" className={`${ghostButton} self-start`} onClick={onBack}>
        <ChevronLeft className="h-4 w-4" aria-hidden="true" /> {text("back")}
      </button>
      <div className="rounded-2xl border border-border bg-card p-4 text-card-foreground">
        <p className="flex items-center gap-2 text-lg font-bold">
          {colorDot(team.color)}
          {name}
        </p>
        <p className="mt-1 text-3xl font-black tabular-nums" aria-live="polite">
          {text("tpTotal", { total: current })}
        </p>
      </div>
      {result && (
        <p className="rounded-2xl border-2 border-green-600 bg-green-50 p-3 font-semibold text-green-900" role="status" data-testid="team-points-result">
          {text("tpAdded", { points: signed(result.points), team: name, total: result.total })}
        </p>
      )}
      {error !== null && <ErrorNotice error={error} className="text-sm text-red-700" />}
      {presets.length > 0 && (
        <div className="flex flex-wrap gap-2" aria-label={text("tpPresets")}>
          {presets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`${ghostButton} disabled:opacity-50`}
              disabled={busy}
              onClick={() => {
                void add(preset.points, preset.name);
              }}
            >
              <span className="min-w-0 truncate">{preset.name}</span> <span className="font-black">{signed(preset.points)}</span>
            </button>
          ))}
        </div>
      )}
      <form onSubmit={submitCustom} className="flex flex-col gap-2">
        <input
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
          }}
          maxLength={120}
          placeholder={text("tpReason")}
          aria-label={text("tpReason")}
          className={inputClass}
        />
        <div className="flex gap-2">
          <input
            type="number"
            inputMode="numeric"
            min={-POINTS_AWARD_MAX}
            max={POINTS_AWARD_MAX}
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
            }}
            placeholder={text("tpAmount")}
            aria-label={text("tpAmount")}
            className={numberInput}
          />
          <button type="submit" className={`${primaryButton} min-w-0 flex-1`} disabled={busy || !amount || Number(amount) === 0}>
            <Plus className="h-4 w-4" aria-hidden="true" /> {text("tpAdd")}
          </button>
        </div>
      </form>
    </div>
  );
}

function TeamPresets({ api, presets, onChanged, text }: { api: OrganizerApi; presets: readonly TeamPreset[]; onChanged: () => Promise<void>; text: ManageText }) {
  const [name, setName] = useState("");
  const [points, setPoints] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const run = async (task: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
      await onChanged();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const addPreset = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => {
      await api.saveTeamPreset({ name, points: Number(points) });
      setName("");
      setPoints("");
    });
  };

  return (
    <section className="mt-2 flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-card-foreground" aria-label={text("tpPresets")} data-testid="team-presets">
      <h3 className="text-sm font-semibold">{text("tpPresets")}</h3>
      {presets.length > 0 && (
        <ul className="flex flex-col divide-y divide-border">
          {presets.map((preset) => (
            <li key={preset.id} className="flex items-center gap-2 py-2">
              <span className="min-w-0 flex-1 truncate">{preset.name}</span>
              <span className="font-semibold">{signed(preset.points)}</span>
              <button
                type="button"
                className="rounded-full p-2"
                disabled={busy}
                onClick={() => {
                  void run(() => api.removeTeamPreset(preset.id));
                }}
                aria-label={text("tpPresetRemove", { name: preset.name })}
              >
                <Trash2 className="h-5 w-5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={addPreset} className="flex flex-col gap-2">
        <input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
          }}
          maxLength={60}
          placeholder={text("tpPresetName")}
          aria-label={text("tpPresetName")}
          className={inputClass}
        />
        <div className="flex gap-2">
          <input
            type="number"
            inputMode="numeric"
            min={-POINTS_AWARD_MAX}
            max={POINTS_AWARD_MAX}
            value={points}
            onChange={(e) => {
              setPoints(e.target.value);
            }}
            placeholder={text("tpPresetPoints")}
            aria-label={text("tpPresetPoints")}
            className={numberInput}
          />
          <button type="submit" className={`${primaryButton} min-w-0 flex-1`} disabled={busy || !name.trim() || !points || Number(points) === 0}>
            <Plus className="h-4 w-4" aria-hidden="true" /> {text("tpPresetAdd")}
          </button>
        </div>
      </form>
      {error !== null && <ErrorNotice error={error} className="text-sm text-red-700" />}
    </section>
  );
}
