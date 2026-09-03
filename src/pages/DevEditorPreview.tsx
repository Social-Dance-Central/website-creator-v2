/**
 * @file DevEditorPreview.tsx
 * @description DEV-ONLY harness to view the editor chrome without Supabase auth
 * or a backend. Mounts EditorLayout with an in-memory sample page so the
 * redesigned toolbar / sidebar / panels / preview / status bar can be inspected
 * locally. The route is gated behind `import.meta.env.DEV` in App.tsx and is
 * never reachable in production. Not part of the product.
 */

import { useRef } from "react";
import { createEditorStore } from "@/store";
import type { EditorStoreApi } from "@/store";
import { EditorLayout } from "@/components/editor/EditorLayout";
import type { Page } from "@/types";

const SAMPLE_PAGE = {
  id: "dev-sample-page",
  owner_id: "dev-owner",
  title: "Social Dance Central",
  tagline:
    "Digital tools for the social dance world. Built for Bachata, WCS, Salsa, Kizomba, Zouk, Tango and more.",
  location_text: "Barcelona, Spain",
  default_language: "en",
  enabled_languages: ["en"],
  hero_layout: "centered",
  hero_height: "large",
  show_hero_title: true,
  show_hero_tagline: true,
  show_hero_location: true,
  show_hero_dates: false,
  main_cta_label: "Get Started Free",
  main_cta_url: "#",
  main_cta_enabled: true,
  // Non-blue (Forest-green) theme so the card glow should track green, not blue.
  color_primary: "#16A34A",
  color_secondary: "#DCFCE7",
  color_accent: "#22C55E",
  color_background: "#F0FDF4",
  color_text: "#14532D",
  color_card: "#DCFCE7",
  color_gradient_end: "#84CC16",
  // Stale blue glow (e.g. carried over from a v1 import or the Light preset) —
  // should NOT override the green theme once the fix lands.
  color_glow: "#1B62F3",
  // Card glow effect ON so the glow color is visible in the canvas.
  card_effect_style: "glow-strong",
  sections: [
    {
      id: "section-about",
      type: "about",
      label: "About",
      show: true,
      sort_order: 0,
      layout: "card",
      content: {
        title: "Built for the dance community",
        text: "Create a polished event site in minutes — schedules, bookings, galleries and more.",
        alignment: "center",
      },
    },
    {
      id: "section-highlights",
      type: "highlights",
      label: "Highlights",
      show: true,
      sort_order: 1,
      layout: "grid",
      content: {
        title: "Why organizers choose us",
        items: [
          { title: "Fast", text: "Launch in minutes." },
          { title: "Flexible", text: "Your brand, your sections." },
          { title: "Connected", text: "Bookings and links built in." },
        ],
      },
    },
    {
      // WhatsApp CTA button — uses the shadcn `bg-primary` class, must fill with
      // the theme color (green), not be transparent.
      id: "section-contact-button",
      type: "button",
      label: "Contáctanos",
      show: true,
      sort_order: 2,
      layout: "card",
      content: {
        buttonLabel: "Escríbenos al Whatsapp",
        buttonType: "whatsapp",
        buttonTarget: "+34600000000",
        buttonAlignment: "center",
        buttonStyle: "primary",
        buttonSubtitle: "Pregúntanos tus dudas por whatsapp",
      },
    },
  ],
} as unknown as Page;

// `?sections=N` pads the sample page to N sections (simple `about` cards, each
// with a subtitle so its card mounts the subtitle Tiptap editor) to reproduce
// editor-panel performance on large real pages — e.g. the 265-section page
// where unmemoized section cards cost ~667ms of scripting per keystroke.
function buildSamplePage(): Page {
  const requested = Number(new URLSearchParams(window.location.search).get("sections") ?? "0");
  if (!Number.isFinite(requested) || requested <= 0) return SAMPLE_PAGE;
  // Generated sections REPLACE the samples: the sample "highlights" section
  // uses the legacy `layout: "grid"`, which the Sections panel can't render.
  const generated = Array.from({ length: requested }, (_, i) => ({
    id: `gen-${String(i + 1)}`,
    type: "about",
    label: `Generated section ${String(i + 1)}`,
    description: `<p>Subtitle for generated section ${String(i + 1)}</p>`,
    show: true,
    sort_order: i,
    layout: "card",
    content: {
      title: `Generated ${String(i + 1)}`,
      text: "Lorem ipsum dolor sit amet, consectetur adipiscing elit.",
      alignment: "left",
    },
    navigation_mode: "menu",
  }));
  return { ...SAMPLE_PAGE, sections: generated } as Page;
}

export default function DevEditorPreview() {
  const storeApiRef = useRef<EditorStoreApi | null>(null);
  if (!storeApiRef.current) {
    storeApiRef.current = createEditorStore();
    storeApiRef.current.getState().setPage(buildSamplePage());
  }
  return (
    <EditorLayout
      storeApi={storeApiRef.current}
      pages={[]}
      onSelectPage={() => undefined}
      onCreatePage={() => undefined}
    />
  );
}
