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
 *   `publishLiveScores`; row-level security lets only organizers write) and THEN,
 *   only once the project accepted them, through POST `/api/v1/live-scores` to the
 *   media-CDN copy, so an app published before the backend was connected (or before
 *   #663), which still reads the CDN, keeps updating until it is republished. A refused
 *   project write (not an organizer) therefore reaches no app; a failed CDN copy after
 *   it is reported as a partial success (warning). A server without media storage
 *   answers 503 to the CDN copy: that is not an error, the project alone is the
 *   destination. Signed out → `needsSignIn`, and the Teams group shows the same
 *   email-code sign-in as the Notifications tab;
 * - otherwise → only POST `/api/v1/live-scores`, which writes them to the media CDN
 *   (server/web/routes/live-scores.ts), as before.
 *
 * More than `LIVE_SCORE_TEAMS_MAX` teams, or a team outside the live-score bounds (points
 * beyond ±1e9, an id over 80 characters), are refused before anything is sent, with a
 * message naming the team (both destinations refuse them). The toast says where the points went. Nothing else on the page is sent. Tracks the
 * last result for the panel. Not covered: an app published WITH a backend that was
 * removed afterwards reads the project the editor no longer writes; it needs a
 * republish (the editor cannot see what a published build reads).
 */
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { i18nextEditor } from "@/i18n/i18n";
import { getAuthHeader } from "@/hooks/editor/use-export";
import { useFestivalOrganizer } from "@/hooks/editor/use-festival-organizer";
import { isLiveScoreEntry, LIVE_SCORE_POINTS_MAX, LIVE_SCORE_TEAM_ID_MAX, LIVE_SCORE_TEAMS_MAX, type OrganizerApi, type OrganizerSession } from "@/lib/public/organizer-api";
import { teamPointsValue } from "@/lib/public/schedule";
import { organizerErrorMessage } from "@/lib/editor/organizer-errors";
import type { Page } from "@/types";

export type PublishScoresState =
  | { status: "idle" }
  | { status: "sending" }
  | { status: "sent"; at: Date }
  | { status: "failed"; error: string };

/** A team as the Schedule tab hands it over: `points` as stored (imports may store `"12"`). */
interface ScoreTeam {
  id?: string;
  name?: string;
  points?: unknown;
}

/**
 * Team id → points for every team with an id, read exactly like the app reads them:
 * the id trimmed and the points through the app's one reader (`teamPointsValue`:
 * `"12"` → 12, unset → 0), so the live scores match what the published build shows
 * (ARCH-SCHED-4, ARCH-SCHED-5).
 */
export function teamPoints(teams: readonly ScoreTeam[]): Record<string, number> {
  const points: Record<string, number> = {};
  for (const team of teams) {
    const id = team.id?.trim();
    if (id) points[id] = teamPointsValue(team.points);
  }
  return points;
}

/**
 * Why the first team outside the live-score bounds cannot be published (translated, naming
 * the team), or null when every team is inside them. Both destinations refuse such a
 * scoreboard (`publish_live_scores()`, organizer-api, the media-CDN route), so it is said
 * here before either is written.
 */
function outOfBoundsTeam(teams: readonly ScoreTeam[]): string | null {
  for (const [index, team] of teams.entries()) {
    const id = team.id?.trim();
    if (!id) continue;
    if (isLiveScoreEntry(id, teamPointsValue(team.points))) continue;
    const name = team.name?.trim() || i18nextEditor.t("Team {{n}}", { n: index + 1 });
    return id.length > LIVE_SCORE_TEAM_ID_MAX
      ? i18nextEditor.t("{{team}} cannot be published: its id is longer than {{max}} characters.", { team: name, max: LIVE_SCORE_TEAM_ID_MAX })
      : i18nextEditor.t("{{team}} cannot be published: points must be between -{{max}} and {{max}}.", { team: name, max: LIVE_SCORE_POINTS_MAX.toLocaleString(i18nextEditor.language) });
  }
  return null;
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
  publish: (teams: readonly ScoreTeam[]) => Promise<void>;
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
    async (teams: readonly ScoreTeam[]) => {
      setState({ status: "sending" });
      try {
        const points = teamPoints(teams);
        // Both destinations refuse a bigger scoreboard (organizer-api, server/web/routes/live-scores.ts):
        // say so before either is written.
        if (Object.keys(points).length > LIVE_SCORE_TEAMS_MAX) {
          throw new Error(i18nextEditor.t("Too many teams: at most {{max}} can be published.", { max: LIVE_SCORE_TEAMS_MAX }));
        }
        const outOfBounds = outOfBoundsTeam(teams);
        if (outOfBounds) throw new Error(outOfBounds);
        if (destination === "backend") {
          if (!api || !api.session) throw new Error(i18nextEditor.t("Sign in to the festival project first."));
          // The project is the authority: the CDN copy is written only once it accepted the
          // points, so a refused publish (not an organizer, RLS) never reaches any app.
          await api.publishLiveScores(points);
          setState({ status: "sent", at: new Date() });
          let cdn: "written" | "unavailable";
          try {
            cdn = await postCdnCopy(pageId, points, { unavailableOk: true });
          } catch (err) {
            toast.warning(i18nextEditor.t("Scores published to the festival project, but the media CDN copy failed ({{error}}). An app published before the festival project was connected will not show them until it is republished.", { error: errorMessage(err) }));
            return;
          }
          if (cdn === "written") {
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
        // A festival-project error in the editor's language, not its English text (ARCH-SCHED-6).
        const error = organizerErrorMessage(err, errorMessage(err));
        setState({ status: "failed", error });
        toast.error(i18nextEditor.t("Could not publish scores: {{error}}", { error }));
      }
    },
    [destination, api, pageId],
  );

  return { state, publish, destination, api, session, needsSignIn: destination === "backend" && session === null };
}
