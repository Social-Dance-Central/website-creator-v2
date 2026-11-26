/**
 * @file PublicPodium.tsx
 * @description The standalone `/podium` page of a published app: a bookmarkable URL
 * (open it on the laptop/projector at the ceremony) that shows the big-screen podium
 * reveal without signing in to /manage. It reads the page's Schedule teams (names,
 * colours, emblems, backgrounds) from the baked pageData and overlays the live totals
 * from the public `/api/live-scores` feed (useLiveTeams) — the same source the in-app
 * scoreboard uses — then hands them to PodiumReveal in its bare, click-to-play mode: no
 * controls, a custom `app_podium_background` image, and one click reveals 3rd → 2nd → 1st
 * two seconds apart. No `onClose`: Close/Esc leaves for the home page. Only generated into
 * the export when Teams & scores is on (see the scaffold's getRoutes + webapp-generator).
 * Prerender/hydration-safe: baked points render first, live totals apply after mount.
 * Export-safe.
 */
import { useMemo } from "react";
import { PodiumReveal } from "@/components/public/manage/PodiumReveal";
import { PublicLanguageProvider } from "@/components/public/PublicLanguageContext";
import { useLiveTeams } from "@/hooks/public/use-live-scores";
import { scheduleFromSections } from "@/lib/public/schedule";
import type { Page } from "@/types";

export function PublicPodium({ page }: { page: Partial<Page> }) {
  const language = page.default_language ?? "en";
  const teams = useMemo(
    () => scheduleFromSections(page.sections, { teams: true, mySchedule: false, language }).teams,
    [page.sections, language],
  );
  const liveTeams = useLiveTeams(teams);
  return (
    <PublicLanguageProvider value={language}>
      <PodiumReveal
        teams={liveTeams}
        showControls={false}
        autoAdvanceMs={PODIUM_REVEAL_GAP_MS}
        backgroundImage={page.app_podium_background || undefined}
      />
    </PublicLanguageProvider>
  );
}

/** Pause between places on the public page: 3rd → (2s) → 2nd → (2s) → 1st. */
const PODIUM_REVEAL_GAP_MS = 2000;
