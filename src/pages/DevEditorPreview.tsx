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
  ],
} as unknown as Page;

export default function DevEditorPreview() {
  const storeApiRef = useRef<EditorStoreApi | null>(null);
  if (!storeApiRef.current) {
    storeApiRef.current = createEditorStore();
    storeApiRef.current.getState().setPage(SAMPLE_PAGE);
  }
  return <EditorLayout storeApi={storeApiRef.current} />;
}
