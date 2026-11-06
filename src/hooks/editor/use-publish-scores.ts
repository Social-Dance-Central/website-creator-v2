/**
 * @file use-publish-scores.ts
 * @description Teams & scores → "Publish scores": sends the editor's current team
 * points where the installed app reads them, in seconds, without a full publish +
 * redeploy. Where a published app reads them is decided by its BUILD
 * (webapp-generator.ts bakes the source into server.js at publish time), not by the
 * page's current settings, so:
 *
 * - the page has a valid festival app backend (`resolveAppBackendConfig`; Teams &
 *   scores does NOT need the Notifications plugin) → the points go into the festival
 *   project's live_scores tables with the ORGANIZER's own session (organizer-api
 *   `publishLiveScores`; row-level security lets only organizers write) AND, at the
 *   same time, through POST `/api/v1/live-scores` to the media-CDN copy, so an app
 *   published before the backend was connected (or before #663), which still reads the
 *   CDN, keeps updating until it is republished. A server without media storage
 *   answers 503 to the CDN copy: that is not an error, the project alone is the
 *   destination. Signed out → `needsSignIn`, and the Teams group shows the same
 *   email-code sign-in as the Notifications tab;
 * - otherwise → only POST `/api/v1/live-scores`, which writes them to the media CDN
 *   (server/web/routes/live-scores.ts), as before.
 *
 * More than `LIVE_SCORE_TEAMS_MAX` teams are refused before anything is sent (both
 * destinations refuse them). The toast says where the points went. Nothing else on the page is sent. Tracks the
 * last result for the panel. Not covered: an app published WITH a backend that was
 * removed afterwards reads the project the editor no longer writes; it needs a
 * republish (the editor cannot see what a published build reads).
 */
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { i18nextEditor } from "@/i18n/i18n";
import { getAuthHeader } from "@/hooks/editor/use-export";
import { useFestivalOrganizer } from "@/hooks/editor/use-festival-organizer";
import { LIVE_SCORE_TEAMS_MAX, type OrganizerApi, type OrganizerSession } from "@/lib/public/organizer-api";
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

/** The message of a thrown value (an Error's message, anything else stringified). */
function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * POST the points to the editor's server, which writes the media-CDN copy. "written",
 * or "unavailable" when the server has no media storage (503) and `unavailableOk`;
 * any other failure throws the server's message.
 */
async function postCdnCopy(
  pageId: string,
  points: Record<string, number>,
  { unavailableOk }: { unavailableOk: boolean },
): Promise<"written" | "unavailable"> {
  const signal = AbortSignal.timeout(PUBLISH_SCORES_TIMEOUT_MS);
  const res = await fetch("/api/v1/live-scores", {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json", Authorization: await getAuthHeader(signal) },
    body: JSON.stringify({ pageId, points }),
  });
  if (res.ok) return "written";
  if (unavailableOk && res.status === 503) return "unavailable";
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  throw new Error(body.error ?? `HTTP ${String(res.status)}`);
}

export interface PublishScores {
  state: PublishScoresState;
  publish: (teams: readonly { id?: string; points?: number }[]) => Promise<void>;
  /** "backend": the festival project (organizer session) plus the media-CDN copy; "cdn": the editor's server → media CDN only. */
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
        const points = teamPoints(teams);
        // Both destinations refuse a bigger scoreboard (organizer-api, server/web/routes/live-scores.ts):
        // say so before either is written.
        if (Object.keys(points).length > LIVE_SCORE_TEAMS_MAX) {
          throw new Error(i18nextEditor.t("Too many teams: at most {{max}} can be published.", { max: LIVE_SCORE_TEAMS_MAX }));
        }
        if (destination === "backend") {
          if (!api || !api.session) throw new Error(i18nextEditor.t("Sign in to the festival project first."));
          const [project, cdn] = await Promise.allSettled([
            api.publishLiveScores(points),
            postCdnCopy(pageId, points, { unavailableOk: true }),
          ]);
          if (project.status === "rejected") throw project.reason;
          setState({ status: "sent", at: new Date() });
          if (cdn.status === "rejected") {
            toast.warning(i18nextEditor.t("Scores published to the festival project, but the media CDN copy failed ({{error}}). An app published before the festival project was connected will not show them until it is republished.", { error: errorMessage(cdn.reason) }));
          } else if (cdn.value === "written") {
            toast.success(i18nextEditor.t("Scores published to the festival project and the media CDN"));
          } else {
            toast.success(i18nextEditor.t("Scores published to the festival project"));
          }
          return;
        }
        await postCdnCopy(pageId, points, { unavailableOk: false });
        setState({ status: "sent", at: new Date() });
        toast.success(i18nextEditor.t("Scores published to the app through the media CDN"));
      } catch (err) {
        const error = errorMessage(err);
        setState({ status: "failed", error });
        toast.error(i18nextEditor.t("Could not publish scores: {{error}}", { error }));
      }
    },
    [destination, api, pageId],
  );

  return { state, publish, destination, api, session, needsSignIn: destination === "backend" && session === null };
}
