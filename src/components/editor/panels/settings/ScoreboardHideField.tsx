/**
 * @file ScoreboardHideField.tsx
 * @description Settings → App layout → "Scoreboard points": Show / Hide (-). Choosing
 * Hide also SAVES the order the cards keep while hidden (`app_scores_hidden_order`):
 * the LIVE ranking read from the festival backend right then (scoreboard + members'
 * points, the same totals the installed app shows), falling back to the page's
 * published points when there is no backend or it can't be read. Baked on publish,
 * so every phone keeps that exact order on every load — without it the app would
 * freeze at its first render, which uses the published points (on BB26 all 0, i.e.
 * the wrong order). Shows the kept order, and can re-read it. Show clears it.
 */
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { appBackendFromPage } from "@/lib/public/app-backend-public";
import { applyLiveScores, fetchBackendScores } from "@/hooks/public/use-live-scores";
import { rankTeams, scheduleFromSections } from "@/lib/public/schedule";
import { timeoutSignal } from "@/lib/public/timeout-signal";
import type { Page } from "@/types";

const READ_TIMEOUT_MS = 8_000;

export interface CapturedOrder {
  /** Team ids, 1st first. */
  ids: string[];
  /** Where the points came from: the live backend, or the page's published points. */
  source: "live" | "published";
}

/**
 * The page's teams ranked by their live points (festival backend, anon read), or by
 * the published points when there is no backend or the read fails / finds nothing.
 */
export async function captureTeamOrder(page: Partial<Page>): Promise<CapturedOrder> {
  const teams = scheduleFromSections(page.sections, { teams: true, mySchedule: false }).teams;
  const backend = appBackendFromPage(page);
  let live = null;
  if (backend) {
    const own = timeoutSignal(READ_TIMEOUT_MS);
    try {
      live = await fetchBackendScores(backend, own.signal);
    } catch {
      live = null;
    } finally {
      own.clear();
    }
  }
  return { ids: rankTeams(applyLiveScores(teams, live)).map((team) => team.id), source: live ? "live" : "published" };
}

export function ScoreboardHideField({
  page,
  hidden,
  updatePage,
}: {
  page: Page;
  hidden: boolean;
  updatePage: (updates: Partial<Page>) => void;
}) {
  const { t } = useTranslation("editor");
  const [reading, setReading] = useState(false);
  const [source, setSource] = useState<CapturedOrder["source"] | null>(null);
  // Each choice bumps this; a read that finishes after a newer choice is dropped.
  const latest = useRef(0);

  const hide = () => {
    const choice = ++latest.current;
    setReading(true);
    void captureTeamOrder(page).then((captured) => {
      if (choice !== latest.current) return;
      setReading(false);
      setSource(captured.source);
      updatePage({ app_scores_hidden: true, app_scores_hidden_order: captured.ids });
    });
  };
  const show = () => {
    latest.current++;
    setReading(false);
    setSource(null);
    updatePage({ app_scores_hidden: false, app_scores_hidden_order: [] });
  };

  const teams = scheduleFromSections(page.sections, { teams: true, mySchedule: false }).teams;
  const nameOf = (id: string) => {
    const team = teams.find((x) => x.id === id);
    return team ? team.name || team.fullName || id : null;
  };
  const kept = hidden
    ? (page.app_scores_hidden_order ?? []).map(nameOf).filter((name): name is string => name !== null)
    : [];

  return (
    <>
      <FieldRow
        label={t("Scoreboard points")}
        help={t("Hide shows “-” on every team and keeps the cards in the live order they had when you hid them — ready for the big-screen reveal in /manage → Points.")}
      >
        <ChromeSegmented<"show" | "hidden">
          ariaLabel={t("Scoreboard points")}
          value={hidden || reading ? "hidden" : "show"}
          onChange={(v) => { if (v === "hidden") hide(); else show(); }}
          options={[
            { value: "show", label: t("Show") },
            { value: "hidden", label: t("Hide (-)") },
          ]}
        />
      </FieldRow>
      {reading && <PanelNote>{t("Reading the live points…")}</PanelNote>}
      {!reading && hidden && (
        <PanelNote>
          <span data-hidden-order>
            {kept.length > 0
              ? `${t("Order kept:")} ${kept.map((name, i) => `${String(i + 1)}. ${name}`).join(" · ")}`
              : t("No order saved yet: the app keeps the order it first shows.")}
          </span>
          {source === "published" && (
            <span className="block">{t("Couldn’t read the live points, so this is the published order.")}</span>
          )}
          <Button type="button" variant="link" size="sm" className="h-auto px-0" onClick={hide}>
            {t("Read the live order again")}
          </Button>
        </PanelNote>
      )}
    </>
  );
}
