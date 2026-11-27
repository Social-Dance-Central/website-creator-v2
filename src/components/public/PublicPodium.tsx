/**
 * @file PublicPodium.tsx
 * @description The standalone `/podium` page of a published app: a bookmarkable URL
 * (open it on the laptop/projector at the ceremony) that shows the big-screen podium
 * reveal without signing in to /manage. It reads the page's Schedule teams (names,
 * colours, emblems, backgrounds) from the baked pageData and overlays the live totals
 * from the public `/api/live-scores` feed (useLiveTeams) — the same source the in-app
 * scoreboard uses — then hands them to PodiumReveal in its bare, click-to-play mode: no
 * controls, and one click reveals 3rd → 2nd → 1st two seconds apart. The full-screen
 * background is the dedicated `app_podium_background` (upload a landscape image), falling
 * back to the app's own full background (`page.hero_image`, the same the app home uses) so
 * it matches the app without a second upload. No `onClose`: Close/Esc leaves for home. Only generated into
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
        // The dedicated full-screen (landscape) Podium background if set, else the app's own
        // full background (the page hero image — the same one the app home uses), so the
        // podium matches the app without a second upload. `hero_image_mobile` is the phone one.
        backgroundImage={page.app_podium_background || page.hero_image || undefined}
      />
    </PublicLanguageProvider>
  );
}

/** Pause between places on the public page: 3rd → (2s) → 2nd → (2s) → 1st. */
const PODIUM_REVEAL_GAP_MS = 2000;
