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

/** A neon-dusk skyline stand-in for the real "Podium background" image, so the preview shows the look with media. */
const DEMO_BG = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900">
    <defs>
      <linearGradient id="s" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#3a1d6e"/><stop offset="0.45" stop-color="#1a0f3a"/><stop offset="1" stop-color="#05030d"/>
      </linearGradient>
      <radialGradient id="g" cx="0.5" cy="0.12" r="0.65">
        <stop offset="0" stop-color="#7b3ff2" stop-opacity="0.55"/><stop offset="1" stop-color="#7b3ff2" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="1600" height="900" fill="url(#s)"/><rect width="1600" height="900" fill="url(#g)"/>
    <rect x="0" y="566" width="1600" height="4" fill="#ff3db5" opacity="0.55"/>
    <g fill="#0b0920">
      <rect x="80" y="520" width="150" height="380"/><rect x="250" y="440" width="120" height="460"/><rect x="390" y="560" width="180" height="340"/>
      <rect x="600" y="400" width="140" height="500"/><rect x="770" y="500" width="160" height="400"/><rect x="960" y="360" width="130" height="540"/>
      <rect x="1110" y="520" width="170" height="380"/><rect x="1300" y="450" width="140" height="450"/><rect x="1460" y="560" width="120" height="340"/>
    </g>
    <g fill="#36e0ff" opacity="0.85">
      <rect x="110" y="548" width="14" height="20"/><rect x="150" y="590" width="14" height="20"/><rect x="285" y="470" width="14" height="22"/>
      <rect x="320" y="520" width="14" height="22"/><rect x="636" y="430" width="14" height="24"/><rect x="680" y="500" width="14" height="24"/>
      <rect x="1000" y="400" width="14" height="24"/><rect x="1040" y="470" width="14" height="24"/><rect x="1340" y="490" width="14" height="22"/>
    </g>
    <g fill="#ff5ac8" opacity="0.8">
      <rect x="420" y="590" width="14" height="22"/><rect x="800" y="540" width="14" height="22"/><rect x="1150" y="560" width="14" height="22"/><rect x="1490" y="600" width="14" height="20"/>
    </g>
  </svg>`,
)}`;

export default function DevPodiumPreview() {
  const page = useMemo(
    () =>
      ({
        title: "Dev Fest",
        app_mode: true,
        app_teams: true,
        app_podium_background: DEMO_BG,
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
                { id: "piroufae", name: "Piroufae", color: "#22C55E", points: 230 },
                { id: "spinvokers", name: "Spinvokers", color: "#3B82F6", points: 245 },
                { id: "eledancers", name: "Eledancers", color: "#F59E0B", points: 190 },
              ],
            },
          },
        ],
      }) as unknown as Partial<Page>,
    [],
  );
  return <PublicPodium page={page} />;
}
