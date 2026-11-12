/**
 * @file use-team-groups.ts
 * @description Schedule → Teams: each team's private WhatsApp group (festival schema 24).
 * The links live ONLY in the festival project (`team_groups`, admins), never in the page
 * content, which every published site carries: each attendee's pass returns just their own
 * team's link. Reads them with the organizer session the Teams group already uses for
 * "Publish scores" (usePublishScores) and saves one team at a time (empty clears it).
 * `status`: "off" (no backend or signed out), "loading", "ready", "outdated" (a project
 * before schema 24) or "failed". Editor-only.
 */
import { useCallback, useEffect, useState } from "react";
import { OrganizerApiError, type OrganizerApi, type OrganizerSession } from "@/lib/public/organizer-api";

export type TeamGroupsStatus = "off" | "loading" | "ready" | "outdated" | "failed";

export interface TeamGroups {
  status: TeamGroupsStatus;
  /** Team id → saved invite link. */
  links: Record<string, string>;
  /** Save, change or clear ("") a team's link; throws the festival project's error. */
  save: (team: { id: string; names: string[] }, url: string) => Promise<void>;
}

export function useTeamGroups(api: OrganizerApi | null, session: OrganizerSession | null): TeamGroups {
  const [status, setStatus] = useState<TeamGroupsStatus>("off");
  const [links, setLinks] = useState<Record<string, string>>({});
  const signedIn = api !== null && session !== null;

  const load = useCallback(async () => {
    if (!api) return;
    try {
      const groups = await api.teamGroups();
      setLinks(Object.fromEntries(groups.map((g) => [g.team_id, g.url])));
      setStatus("ready");
    } catch (err) {
      setStatus(err instanceof OrganizerApiError && err.reason === "needs_setup" ? "outdated" : "failed");
    }
  }, [api]);

  useEffect(() => {
    if (!signedIn) {
      setStatus("off");
      setLinks({});
      return;
    }
    setStatus("loading");
    void load();
  }, [signedIn, load]);

  const save = useCallback(
    async (team: { id: string; names: string[] }, url: string) => {
      if (!api) return;
      await api.setTeamGroup(team, url);
      await load();
    },
    [api, load],
  );

  return { status, links, save };
}
