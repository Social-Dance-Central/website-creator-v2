/**
 * @file DevPodiumPreview.tsx
 * @description Dev-only harness for the published app's standalone podium page
 * (`/dev/podium`): mounts PublicPodium against a sample page whose Schedule section has
 * teams with points, so the big-screen reveal (2nd → 1st → 3rd, Reveal button / click /
 * Space / →) can be eyeballed without an export or a festival backend. The points are
 * the baked baseline (no live `/api/live-scores` outside an installed app). `&dark=1`
 * applies a dark festival theme. Only reachable when `import.meta.env.DEV` is true.
 */
import { useMemo } from "react";
import { PublicPodium } from "@/components/public/PublicPodium";
import type { Page } from "@/types";

export default function DevPodiumPreview() {
  const page = useMemo(
    () =>
      ({
        title: "Dev Fest",
        app_mode: true,
        app_teams: true,
        default_language: "en",
        ...(new URLSearchParams(window.location.search).get("dark") != null
          ? { color_primary: "#F97316", color_background: "#0B0F1E", color_text: "#F1F5F9", color_card: "#151B2E" }
          : { color_primary: "150 60% 35%", color_background: "150 20% 97%" }),
        sections: [
          {
            id: "dev-schedule",
            type: "schedule",
            show: true,
            sort_order: 0,
            content: {
              teams: [
                { id: "piroufae", name: "Piroufae", color: "#22C55E", points: 48 },
                { id: "spinvokers", name: "Spinvokers", color: "#3B82F6", points: 61 },
                { id: "eledancers", name: "Eledancers", color: "#F59E0B", points: 37 },
              ],
            },
          },
        ],
      }) as unknown as Partial<Page>,
    [],
  );
  return <PublicPodium page={page} />;
}
