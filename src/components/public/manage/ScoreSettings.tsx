/**
 * @file ScoreSettings.tsx
 * @description The admins' points settings on `/manage` (festival schema 21), under the
 * scanner's "Where are you scoring?": the points one class gives (every scan in a room), and
 * the special events (battles), each with the points it gives a person once. An event that
 * already gave points cannot be removed (`event_has_points`). Export-safe.
 */
import { useEffect, useState, type SyntheticEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { POINTS_AWARD_MAX, type OrganizerApi, type ScoreSetup } from "@/lib/public/organizer-api";
import { ErrorNotice } from "./ErrorNotice";
import { ghostButton, inputClass, primaryButton, useManageText } from "./manage-ui";

const numberInput = inputClass.replace("w-full", "w-24 shrink-0");

export function ScoreSettings({ api, setup, onChanged }: { api: OrganizerApi; setup: ScoreSetup; onChanged: () => Promise<void> }) {
  const text = useManageText();
  const [classPoints, setClassPoints] = useState(String(setup.classPoints));
  const [name, setName] = useState("");
  const [points, setPoints] = useState("");
  const [repeatable, setRepeatable] = useState(false);
  const [scoreAllowed, setScoreAllowed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    setClassPoints(String(setup.classPoints));
  }, [setup.classPoints]);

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

  const saveClassPoints = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(() => api.setClassPoints(Number(classPoints)));
  };

  const addEvent = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => {
      await api.savePointsEvent({ name, points: Number(points), repeatable, scoreAllowed });
      setName("");
      setPoints("");
      setRepeatable(false);
      setScoreAllowed(false);
    });
  };

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-card-foreground" aria-label={text("scoreSettings")} data-testid="score-settings">
      <h2 className="text-base font-bold">{text("scoreSettings")}</h2>
      <form onSubmit={saveClassPoints} className="flex items-center gap-2">
        <label htmlFor="class-points" className="min-w-0 flex-1 text-sm font-semibold">{text("classPoints")}</label>
        <input
          id="class-points"
          type="number"
          inputMode="numeric"
          min={1}
          max={POINTS_AWARD_MAX}
          value={classPoints}
          onChange={(e) => {
            setClassPoints(e.target.value);
          }}
          className={numberInput}
        />
        <button type="submit" className={ghostButton} disabled={busy || Number(classPoints) === setup.classPoints}>
          {text("save")}
        </button>
      </form>
      <h3 className="mt-1 text-sm font-semibold">{text("scoreEvents")}</h3>
      {setup.events.length > 0 && (
        <ul className="flex flex-col divide-y divide-border">
          {setup.events.map((ev) => (
            <li key={ev.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2">
              <span className="min-w-0 flex-1 truncate">{ev.name}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{text(ev.repeatable ? "eventEachScan" : "eventOncePerPerson")}</span>
              <span className="font-semibold">+{ev.points}</span>
              <button
                type="button"
                className="rounded-full p-2"
                disabled={busy}
                onClick={() => {
                  void run(() => api.removePointsEvent(ev.id));
                }}
                aria-label={text("eventRemove", { name: ev.name })}
              >
                <Trash2 className="h-5 w-5" aria-hidden="true" />
              </button>
              <label className="flex w-full items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={ev.scoreAllowed ?? false}
                  disabled={busy}
                  onChange={() => {
                    void run(() =>
                      api.savePointsEvent({ id: ev.id, name: ev.name, points: ev.points, repeatable: ev.repeatable, scoreAllowed: !(ev.scoreAllowed ?? false) }),
                    );
                  }}
                  className="h-4 w-4"
                  aria-label={text("eventScoreAllowedToggle", { name: ev.name })}
                />
                {text("eventScoreAllowed")}
              </label>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={addEvent} className="flex flex-col gap-2">
        <input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
          }}
          maxLength={60}
          placeholder={text("eventName")}
          aria-label={text("eventName")}
          className={inputClass}
        />
        <div className="flex gap-2">
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={POINTS_AWARD_MAX}
            value={points}
            onChange={(e) => {
              setPoints(e.target.value);
            }}
            placeholder={text("eventPoints")}
            aria-label={text("eventPoints")}
            className={numberInput}
          />
          <button type="submit" className={`${primaryButton} min-w-0 flex-1`} disabled={busy || !name.trim() || !points}>
            <Plus className="h-4 w-4" aria-hidden="true" /> {text("eventAdd")}
          </button>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={repeatable}
            onChange={(e) => {
              setRepeatable(e.target.checked);
            }}
            className="h-4 w-4"
          />
          {text("eventRepeatable")}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={scoreAllowed}
            onChange={(e) => {
              setScoreAllowed(e.target.checked);
            }}
            className="h-4 w-4"
          />
          {text("eventScoreAllowed")}
        </label>
      </form>
      {error !== null && <ErrorNotice error={error} className="text-sm text-red-700" />}
    </section>
  );
}
