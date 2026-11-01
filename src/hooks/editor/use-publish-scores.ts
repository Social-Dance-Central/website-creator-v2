/**
 * @file use-publish-scores.ts
 * @description Teams & scores → "Publish scores": POSTs the editor's current team
 * points to `/api/v1/live-scores`, which writes them where the installed app polls
 * (server/web/routes/live-scores.ts). Seconds instead of a full publish + redeploy;
 * nothing else on the page is sent. Tracks the last result for the panel.
 */
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { i18nextEditor } from "@/i18n/i18n";
import { getAuthHeader } from "@/hooks/editor/use-export";

export type PublishScoresState =
  | { status: "idle" }
  | { status: "sending" }
  | { status: "sent"; at: Date }
  | { status: "failed"; error: string };

/** Team id → points for every team with an id (unset points count as 0). */
export function teamPoints(teams: readonly { id?: string; points?: number }[]): Record<string, number> {
  const points: Record<string, number> = {};
  for (const team of teams) {
    if (team.id) points[team.id] = typeof team.points === "number" && Number.isFinite(team.points) ? team.points : 0;
  }
  return points;
}

/** Auth header lookup + POST share this one budget. */
const PUBLISH_SCORES_TIMEOUT_MS = 15_000;

export function usePublishScores(pageId: string) {
  const [state, setState] = useState<PublishScoresState>({ status: "idle" });

  const publish = useCallback(
    async (teams: readonly { id?: string; points?: number }[]) => {
      setState({ status: "sending" });
      try {
        const signal = AbortSignal.timeout(PUBLISH_SCORES_TIMEOUT_MS);
        const res = await fetch("/api/v1/live-scores", {
          method: "POST",
          signal,
          headers: { "Content-Type": "application/json", Authorization: await getAuthHeader(signal) },
          body: JSON.stringify({ pageId, points: teamPoints(teams) }),
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error ?? `HTTP ${String(res.status)}`);
        }
        setState({ status: "sent", at: new Date() });
        toast.success(i18nextEditor.t("Scores published to the app"));
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        setState({ status: "failed", error });
        toast.error(i18nextEditor.t("Could not publish scores: {{error}}", { error }));
      }
    },
    [pageId],
  );

  return { state, publish };
}
