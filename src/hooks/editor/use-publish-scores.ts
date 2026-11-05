/**
 * @file use-publish-scores.ts
 * @description Teams & scores → "Publish scores": sends the editor's current team
 * points where the installed app reads them, in seconds, without a full publish +
 * redeploy. Two destinations, one rule (the export's server.js follows the same one,
 * webapp-generator.ts):
 *
 * - the page has a valid festival app backend (`resolveAppBackendConfig`; Teams &
 *   scores does NOT need the Notifications plugin) → the points go straight into the
 *   festival project's live_scores tables with the ORGANIZER's own session
 *   (organizer-api `publishLiveScores`; row-level security lets only organizers write).
 *   The editor's server is not involved. Signed out → `needsSignIn`, and the Teams
 *   group shows the same email-code sign-in as the Notifications tab;
 * - otherwise → POST `/api/v1/live-scores`, which writes them to the media CDN
 *   (server/web/routes/live-scores.ts), as before.
 *
 * Nothing else on the page is sent. Tracks the last result for the panel.
 */
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { i18nextEditor } from "@/i18n/i18n";
import { getAuthHeader } from "@/hooks/editor/use-export";
import { useFestivalOrganizer } from "@/hooks/editor/use-festival-organizer";
import type { OrganizerApi, OrganizerSession } from "@/lib/public/organizer-api";
import type { Page } from "@/types";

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

type ScoresPage = Pick<Page, "id"> & Pick<Partial<Page>, "app_backend_url" | "app_backend_anon_key" | "app_push_public_key">;

export interface PublishScores {
  state: PublishScoresState;
  publish: (teams: readonly { id?: string; points?: number }[]) => Promise<void>;
  /** "backend": the festival project (organizer session); "cdn": the editor's server → media CDN. */
  destination: "backend" | "cdn";
  /** The festival project's organizer client (backend destination only). */
  api: OrganizerApi | null;
  session: OrganizerSession | null;
  /** Backend destination without an organizer session: show the sign-in, not the button. */
  needsSignIn: boolean;
}

/** `apiOverride`: test seam for the festival project's organizer client. */
export function usePublishScores(page: ScoresPage, apiOverride?: OrganizerApi | null): PublishScores {
  const [state, setState] = useState<PublishScoresState>({ status: "idle" });
  const { backend, api, session } = useFestivalOrganizer(page, apiOverride);
  const destination = backend ? "backend" : "cdn";
  const pageId = page.id;

  const publish = useCallback(
    async (teams: readonly { id?: string; points?: number }[]) => {
      setState({ status: "sending" });
      try {
        if (destination === "backend") {
          if (!api || !api.session) throw new Error(i18nextEditor.t("Sign in to the festival project first."));
          await api.publishLiveScores(teamPoints(teams));
        } else {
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
        }
        setState({ status: "sent", at: new Date() });
        toast.success(i18nextEditor.t("Scores published to the app"));
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        setState({ status: "failed", error });
        toast.error(i18nextEditor.t("Could not publish scores: {{error}}", { error }));
      }
    },
    [destination, api, pageId],
  );

  return { state, publish, destination, api, session, needsSignIn: destination === "backend" && session === null };
}
