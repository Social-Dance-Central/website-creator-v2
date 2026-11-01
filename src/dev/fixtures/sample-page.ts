/**
 * @file sample-page.ts
 * @description The in-memory sample page the dev editor harness (DevEditorPreview)
 * mounts, so the editor chrome can be inspected without Supabase or a backend.
 * Dev-only fixture; never imported by product code.
 */

import type { Page } from "@/types";

export const SAMPLE_PAGE = {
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
  // A few social links so the Social links editor's ChromeItemList has draggable
  // rows to inspect (grip drag + Alt+↑/↓ keyboard reorder).
  social_links: [
    { platform: "instagram", url: "https://instagram.com/socialdancecentral" },
    { platform: "facebook", url: "https://facebook.com/socialdancecentral" },
    { platform: "youtube", url: "https://youtube.com/@socialdancecentral" },
    { platform: "tiktok", url: "https://tiktok.com/@socialdancecentral" },
  ],
  // Non-blue (Forest-green) theme so the card glow should track green, not blue.
  color_primary: "#16A34A",
  color_secondary: "#DCFCE7",
  color_accent: "#22C55E",
  color_background: "#F0FDF4",
  color_text: "#14532D",
  color_card: "#DCFCE7",
  color_gradient_end: "#84CC16",
  // Stale blue glow (e.g. carried over from an import or the Light preset) —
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
      // Hero section — exercises HeroSectionEditor's accordion disclosure (Layout
      // & Height / Display / Text Content / Buttons) for the C-D2 review.
      id: "section-hero",
      type: "hero",
      label: "Hero",
      show: true,
      sort_order: 0,
      layout: "full-width",
      content: {
        title: "Dance with us",
        hero_layout: "centered",
        hero_height: "large",
        hero_subtitle: "Weekly socials, workshops and more.",
        location_text: "Barcelona, Spain",
        show_hero_buttons: true,
      },
    },
    {
      // Small enhanced gallery — exercises EnhancedGalleryEditor's accordion
      // disclosure (Gallery settings / Images) for the C-D2 review.
      id: "section-enhanced-gallery",
      type: "enhanced_gallery",
      label: "Gallery",
      show: true,
      sort_order: 0,
      layout: "full-width",
      content: {
        enhancedGalleryImages: [
          { url: "https://picsum.photos/seed/eg1/600/400", altText: "Class 1", width: 600, height: 400 },
          { url: "https://picsum.photos/seed/eg2/600/400", altText: "Class 2", width: 600, height: 400 },
          { url: "https://picsum.photos/seed/eg3/600/400", altText: "Class 3", width: 600, height: 400 },
        ],
        enhancedGalleryLayout: "masonry",
        enhancedGalleryColumns: 3,
        enhancedGalleryImageFit: "cover",
        enhancedGalleryGap: "normal",
      },
    },
    {
      id: "section-highlights",
      type: "highlights",
      label: "Highlights",
      show: true,
      sort_order: 1,
      layout: "card",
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
      // Countdown — lets the countdown editor's field controls (date box, style
      // picker, alignment) be inspected in the harness.
      id: "section-countdown",
      type: "countdown",
      label: "Countdown",
      show: true,
      sort_order: 2,
      layout: "card",
      content: {
        countdownTargetDate: "2026-12-31",
        countdownTargetTime: "20:00",
        countdownStyle: "cards",
        countdownAlignment: "center",
      },
    },
    {
      // Testimonials — exercises the ChromeItemList-based editor (grip-drag
      // reorder, per-row author name / quote / rating / photo).
      id: "section-testimonials",
      type: "testimonials",
      label: "Testimonials",
      show: true,
      sort_order: 2,
      layout: "card",
      content: {
        testimonials: [
          { quote: "Best dance classes in town!", authorName: "Ana García", authorTitle: "Student", rating: 5 },
          { quote: "The instructors are amazing.", authorName: "Luis Pérez", authorTitle: "Member", rating: 4 },
          { quote: "Highly recommend the salsa course.", authorName: "María López", authorTitle: "Instructor", rating: 5 },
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
        buttonStyle: "solid",
        buttonSubtitle: "Pregúntanos tus dudas por whatsapp",
      },
    },
  ],
} as unknown as Page;
