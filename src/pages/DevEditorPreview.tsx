/**
 * @file DevEditorPreview.tsx
 * @description DEV-ONLY harness to view the editor chrome without Supabase auth
 * or a backend. Mounts EditorLayout with an in-memory sample page so the
 * redesigned toolbar / sidebar / panels / preview / status bar can be inspected
 * locally. The route is gated behind `import.meta.env.DEV` in App.tsx and is
 * never reachable in production. Not part of the product.
 */

import { useEffect, useRef } from "react";
import { createEditorStore, useAuthStore, useUIStore, useChromeThemeStore } from "@/store";
import type { EditorStoreApi } from "@/store";
import { EditorLayout } from "@/components/editor/EditorLayout";
import type { Page, Section } from "@/types";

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

/**
 * Perf harness: append `?gallery=600` (optionally `&layout=masonry|grid|justified|strip`
 * and `&fit=contain|cover`) to inject a large enhanced-gallery section so the
 * progressive-loading / lazy-image behaviour can be eyeballed in the preview.
 */
function buildGallerySection(): Section | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const count = Number(params.get("gallery"));
  if (!Number.isFinite(count) || count <= 0) return null;
  const layout = params.get("layout") ?? "masonry";
  const fit = params.get("fit") ?? "contain";
  const images = Array.from({ length: Math.min(count, 5000) }, (_, i) => ({
    url: `https://picsum.photos/seed/g${String(i)}/600/400`,
    altText: `Image ${String(i + 1)}`,
    width: 600,
    height: 400,
  }));
  return {
    id: "section-perf-gallery",
    type: "enhanced_gallery",
    label: "Perf Gallery",
    show: true,
    sort_order: 3,
    layout: "full-width",
    content: {
      enhancedGalleryImages: images,
      enhancedGalleryLayout: layout,
      enhancedGalleryColumns: 4,
      enhancedGalleryImageFit: fit,
      enhancedGalleryGap: "normal",
    },
  } as unknown as Section;
}

/**
 * Perf harness: append `?tickettailor=1` to inject a TicketTailor section below
 * the existing sample sections (so it starts below the fold) — used to eyeball
 * the lazy, scroll-triggered widget-script injection (useInView in
 * TicketTailorSection). Override the embed with `?tt_url=<tickettailor.com URL>`.
 */
function buildTicketTailorSection(): Section | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  if (params.get("tickettailor") == null) return null;
  const ttUrl = params.get("tt_url") ?? "https://www.tickettailor.com/checkout/view-event/id/1234567";
  return {
    id: "section-perf-tickettailor",
    type: "ticket_tailor",
    label: "Tickets",
    show: true,
    sort_order: 98,
    layout: "full-width",
    content: {
      ticketTailorShortcode: `url="${ttUrl}"`,
      ticketTailorAlignment: "center",
    },
  } as unknown as Section;
}

/**
 * App-mode harness: append `?app=1` to turn the sample into a festival app with
 * Teams & scores on — five menu pages (one external), a Workshops page holding a
 * Schedule with three scored teams and two days of sessions (bookmark them to try
 * the My schedule share image), and an email link in the compact footer.
 * Schedule tab → Instagram export test knobs: `&friday=N` adds N extra Friday
 * sessions (a stress case for the poster's fit/split) and `&export_bg=<url>`
 * pre-sets the export background (the harness has no upload backend).
 */
const FAKE_BACKEND_URL = "https://abcdefghijklmnopqrst.supabase.co";
const FAKE_APP_ORIGIN = "https://app.festival.test";
/** Shaped like a VAPID public key (65-byte point, base64url): enough for the editor's checks. */
const FAKE_PUSH_PUBLIC_KEY = "B" + "A".repeat(86);

let fakeNotificationsInstalled = false;
/**
 * In-memory stand-in for the festival project's Auth + REST and the published app's
 * push routes, wrapped around window.fetch for the two fake origins only. Any code is
 * accepted at sign-in; announcements persist for the page's life.
 */
function installFakeNotificationsBackend(): void {
  if (fakeNotificationsInstalled) return;
  fakeNotificationsInstalled = true;
  const announcements: Array<Record<string, unknown>> = [
    { id: "n1", title: "Doors open at 18:00", body: "Registration is on the first floor.", url: null, publish_at: new Date(Date.now() - 3600_000).toISOString(), created_at: new Date(Date.now() - 3600_000).toISOString(), sent_at: new Date(Date.now() - 3500_000).toISOString(), announcement_deliveries: [{ sent: 118, failed: 2, finished_at: new Date(Date.now() - 3490_000).toISOString() }] },
    { id: "n2", title: "Secret afterparty", body: "Room 2, after the show.", url: "/schedule", publish_at: new Date(Date.now() + 86400_000).toISOString(), created_at: new Date().toISOString(), sent_at: null, announcement_deliveries: [] },
  ];
  let subscribers = 120;
  let stale = 2;
  const realFetch = window.fetch.bind(window);
  const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (!url.startsWith(FAKE_BACKEND_URL) && !url.startsWith(FAKE_APP_ORIGIN)) return realFetch(input, init);
    await new Promise((r) => setTimeout(r, 300));
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    if (url.includes("/auth/v1/otp")) return json({});
    if (url.includes("/auth/v1/verify")) return json({ access_token: "dev", refresh_token: "dev", expires_in: 3600, user: { email: body.email } });
    if (url.includes("/auth/v1/logout")) return json({});
    if (url.includes("/rest/v1/rpc/organizer_push_stats")) return json([{ subscribers, stale }]);
    if (url.includes("/rest/v1/announcements")) {
      const idMatch = /id=eq\.([^&]+)/.exec(url);
      if (method === "POST") {
        const row = { id: `n${String(announcements.length + 1)}`, title: body.title, body: body.body ?? null, url: body.url ?? null, publish_at: body.publish_at ?? new Date().toISOString(), created_at: new Date().toISOString(), sent_at: null, announcement_deliveries: [] };
        announcements.unshift(row);
        return json([row]);
      }
      if (method === "DELETE" && idMatch) {
        const i = announcements.findIndex((a) => a.id === decodeURIComponent(idMatch[1] ?? ""));
        if (i >= 0) announcements.splice(i, 1);
        return new Response(null, { status: 204 });
      }
      return json([...announcements].sort((a, b) => String(b.publish_at).localeCompare(String(a.publish_at))));
    }
    if (url.endsWith("/api/v1/announcements/dispatch")) {
      const due = announcements.filter((a) => !a.sent_at && new Date(String(a.publish_at)).getTime() <= Date.now());
      const results = due.map((a) => { a.sent_at = new Date().toISOString(); a.announcement_deliveries = [{ sent: subscribers - stale, failed: stale, finished_at: a.sent_at }]; return { id: a.id, sent: subscribers - stale, failed: stale }; });
      return json({ ok: true, results });
    }
    if (url.endsWith("/api/v1/push/prune")) {
      const removed = stale;
      subscribers -= stale;
      stale = 0;
      return json({ ok: true, removed, remaining: subscribers });
    }
    return json({ message: "not found" }, 404);
  };
}

function applyAppHarness(page: Page): Page {
  if (typeof window === "undefined") return page;
  if (new URLSearchParams(window.location.search).get("app") == null) return page;
  const search = new URLSearchParams(window.location.search);
  const extraFriday = Math.min(80, Math.max(0, Number(search.get("friday")) || 0));
  const exportBackground = search.get("export_bg") ?? "";
  // Sample levels, spread pseudo-randomly over the sessions (stable per index so screenshots don't shuffle).
  const SAMPLE_LEVELS = ["open", "inter", "adv-lvl"] as const;
  const randomLevel = (i: number) => SAMPLE_LEVELS[(i * 7 + 3) % SAMPLE_LEVELS.length] ?? "open";
  const stressSessions = Array.from({ length: extraFriday }, (_, i) => {
    const minutes = 8 * 60 + i * 20;
    const at = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    return {
      id: `x${String(i)}`, dayId: "fri", title: `Stress workshop ${String(i + 1)}: bachata footwork and musicality`,
      artists: i % 3 === 0 ? "Ana & Leo" : "Kim", start: at(minutes), end: at(minutes + 15),
      roomId: i % 4 === 0 ? "all" : i % 2 === 0 ? "r1" : "r2", categoryId: i % 5 === 0 ? "party" : "ws",
      levelId: randomLevel(i),
    };
  });
  const node = (id: string, label: string, sort: number, extra: Record<string, unknown> = {}) =>
    ({
      id,
      type: "metadata",
      label,
      show: true,
      sort_order: sort,
      layout: "card",
      navigation_mode: "page",
      page_slug: id,
      content: {},
      ...extra,
    }) as unknown as Section;
  const sections: Section[] = [
    node("workshops", "Workshops", 0),
    {
      id: "app-schedule",
      type: "schedule",
      label: "Schedule",
      show: true,
      sort_order: 1,
      layout: "card",
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: "workshops",
      content: {
        days: [{ id: "fri", label: "Friday" }, { id: "sat", label: "Saturday" }],
        rooms: [{ id: "r1", name: "Room 1" }, { id: "r2", name: "Room 2" }, { id: "r3", name: "Room 3" }],
        categories: [
          { id: "ws", label: "Workshop", color: "#4B36A0" },
          { id: "party", label: "Party", color: "#762D76" },
          { id: "adv", label: "Special adventure", color: "#B5410F" },
        ],
        levels: [
          { id: "open", label: "Open level", color: "#15803D" },
          { id: "inter", label: "Intermediate", color: "#B45309" },
          { id: "adv-lvl", label: "Advanced" },
        ],
        teams: [
          { id: "ele", name: "Eledancers", color: "#21B7B7", points: 120 },
          // Same-origin art so the share image can draw it (the media CDN has no CORS).
          { id: "pir", name: "Piroufae", fullName: "The Piroufae Collective", color: "#1FAF7B", points: 145, background: "/branding/sdc-banner.jpg", emblem: "/branding/sdc-symbol.png" },
          { id: "spin", name: "Spinvokers", color: "#E040FB", points: 90 },
        ],
        // Sessions to bookmark for the My schedule plugin's share image.
        sessions: [
          { id: "f1", dayId: "fri", title: "Musicality from scratch", artists: "Ana & Leo", start: "18:00", end: "18:55", roomId: "r1", categoryId: "ws", levelId: "open" },
          { id: "f2", dayId: "fri", title: "Spins & turns", artists: "Kim", start: "18:00", end: "18:55", roomId: "r2", categoryId: "ws", teamId: "pir", levelId: "adv-lvl" },
          // Starts 15 min into the 18:00 row in a third room: a staggered third column.
          { id: "f2b", dayId: "fri", title: "Footwork drills", artists: "Ana & Leo", start: "18:15", end: "19:10", roomId: "r3", categoryId: "ws", levelId: "open" },
          // Two columns 20 min apart; 19:30 vs 20:00 (30 min) would be separate rows.
          { id: "f4", dayId: "fri", title: "Body movement", artists: "Lisa", start: "19:30", end: "20:30", roomId: "r1", categoryId: "ws", levelId: "inter" },
          { id: "f5", dayId: "fri", title: "Musicality lab", artists: "Daniel & Desirée", start: "19:50", end: "20:45", roomId: "r2", categoryId: "ws", teamId: "ele", levelId: "adv-lvl" },
          { id: "f0", dayId: "fri", title: "Magical City Tour Through Amsterdam: Meet in Front of Central Station (14:30 at CanDance)", artists: "Your local guide", start: "14:30", end: "17:30", roomId: "all", categoryId: "adv", levelId: "open" },
          { id: "f3", dayId: "fri", title: "Welcome party", artists: "DJ Nova", start: "22:00", roomId: "all", categoryId: "party", levelId: "inter" },
          { id: "s1", dayId: "sat", title: "Bachata sensual flow", artists: "Daniel & Desirée", start: "11:00", end: "12:00", roomId: "r1", categoryId: "ws", levelId: "inter" },
          // Overlapping starts in other rooms: staggered cards in one row (15 and 25 min after 11:00).
          { id: "s1b", dayId: "sat", title: "Footwork drills", artists: "Kim", start: "11:15", end: "12:15", roomId: "r2", categoryId: "ws", levelId: "open" },
          { id: "s1c", dayId: "sat", title: "Body movement", artists: "Ana & Leo", start: "11:25", end: "12:00", roomId: "r3", categoryId: "ws", levelId: "adv-lvl" },
          { id: "s2", dayId: "sat", title: "Ladies styling", artists: "Lisa", start: "12:15", end: "13:15", roomId: "r2", categoryId: "ws", levelId: "open" },
          // Two columns, 25 min apart.
          { id: "s2b", dayId: "sat", title: "Musicality lab", artists: "Daniel & Desirée", start: "12:40", end: "13:30", roomId: "r1", categoryId: "ws", teamId: "ele", levelId: "inter" },
          ...stressSessions,
        ],
        ...(exportBackground ? { export_background: exportBackground } : {}),
      },
    } as unknown as Section,
    node("battles", "Battles & Challenges", 2),
    node("health", "Physio, Health & Safety", 3),
    node("merch", "Buy Merch", 4, { navigation_mode: "external", content: { external_url: "https://example.com/merch" } }),
    node("venue", "Venue", 5),
  ];
  // `?notifications=1`: the Notifications plugin with a fake festival backend (see
  // installFakeNotificationsBackend) so the Notifications tab can be driven end to end.
  const notifications = search.get("notifications") != null;
  if (notifications) installFakeNotificationsBackend();
  return {
    ...page,
    app_mode: true,
    app_teams: true,
    ...(notifications
      ? {
        app_notifications: true,
        app_backend_url: FAKE_BACKEND_URL,
        app_backend_anon_key: "sb_publishable_dev-harness",
        app_push_public_key: FAKE_PUSH_PUBLIC_KEY,
        canonical_url: FAKE_APP_ORIGIN,
      }
      : {}),
    // `&lang=es`: the site's language, to check the built-in app chrome (ui-strings) in it.
    ...(search.get("lang") ? { default_language: search.get("lang") as string, enabled_languages: [search.get("lang") as string] } : {}),
    // `&dark=1`: a dark festival theme (the sample's light Forest theme leaves the app's white-ink cards unreadable).
    ...(search.get("dark") != null
      ? { color_primary: "#22C55E", color_secondary: "#1E293B", color_accent: "#F472B6", color_background: "#0B1020", color_text: "#F1F5F9", color_card: "#151B2E", color_gradient_end: "#1E1B4B", color_glow: "#22C55E" }
      : {}),
    app_menu_style: "glass",
    app_home_layout: "overlay",
    // Wide display font + long team names: the tightest fit for the scoreboard.
    font_heading: "Orbitron",
    sections,
    social_links: [
      { id: "wa", platform: "whatsapp", url: "https://chat.whatsapp.com/x" },
      { id: "ig", platform: "instagram", url: "https://instagram.com/x" },
      { id: "fb", platform: "facebook", url: "https://facebook.com/x" },
      { id: "em", platform: "email", url: "info@example.com" },
    ],
  } as Page;
}

/**
 * Real-page harness: `?page_url=<url>` replaces the sample with a page export
 * (`{ page }`, as downloaded from the editor, or a bare page object) once it has
 * loaded — e.g. a JSON dropped under `.context/` (git-ignored, served by Vite at
 * `/.context/<file>`), to check a change against real festival data.
 *
 * Page-menu harness: `?pagemenu=1` adds an "Info" page with "Venue" and "FAQ"
 * sub-pages. `?pagemenu=app` also turns app mode on and adds the (app-only) Page
 * menu sections: one on the home page and one on Info (its sub-pages). Separate
 * from `?app=1` above, which replaces the sample's pages with its own.
 * `&slug=<page>` opens a sub-page in the preview (e.g. `&slug=info`).
 */
function buildPageMenuDemo(): { sections: Section[]; app: boolean } | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  if (params.get("pagemenu") == null) return null;
  const node = (id: string, label: string, slug: string, sort: number, extra: Record<string, unknown> = {}) =>
    ({ id, type: "metadata", label, show: true, sort_order: sort, layout: "card", navigation_mode: "page", page_slug: slug, content: {}, ...extra }) as unknown as Section;
  const onPage = (id: string, type: string, label: string, parent: string, sort: number, content: Record<string, unknown>) =>
    ({ id, type, label, show: true, sort_order: sort, layout: "card", navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: parent, content }) as unknown as Section;
  const app = params.get("pagemenu") === "app";
  const pageMenus: Section[] = app
    ? [
        { id: "pm-home", type: "page_menu", label: "Explore", show: true, sort_order: 2, layout: "card", navigation_mode: "menu", content: { menu_style: "theme" } } as unknown as Section,
        onPage("pm-info", "page_menu", "Info menu", "node-info", 53, { menu_style: "glass" }),
      ]
    : [];
  return {
    app,
    sections: [
      node("node-info", "Info", "info", 50, { content: { page_subtitle: "Everything you need to know" } }),
      node("node-venue", "Venue", "venue", 51, { parent_section_id: "node-info" }),
      node("node-faq", "FAQ", "faq", 52, { parent_section_id: "node-info" }),
      onPage("venue-about", "about", "Getting there", "node-venue", 54, { text: "<p>Metro L3, Paral·lel.</p>" }),
      ...pageMenus,
    ],
  };
}

export default function DevEditorPreview() {
  const storeApiRef = useRef<EditorStoreApi | null>(null);
  const pageUrl = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("page_url");
  useEffect(() => {
    if (!pageUrl) return;
    const store = storeApiRef.current;
    let cancelled = false;
    fetch(pageUrl)
      .then((r) => r.json())
      .then((json: unknown) => {
        const data = json as { page?: Page } | Page;
        const loaded = "page" in data && data.page ? data.page : (data as Page);
        if (!cancelled && store) store.getState().setPage(loaded);
      })
      // eslint-disable-next-line no-console -- dev-only harness: surface a bad URL in the console
      .catch((e: unknown) => { console.error("page_url: could not load the page", e); });
    return () => { cancelled = true; };
  }, [pageUrl]);
  if (!storeApiRef.current) {
    storeApiRef.current = createEditorStore();
    const pageMenuDemo = buildPageMenuDemo();
    const extraSections = [
      buildGallerySection(),
      buildTicketTailorSection(),
      ...(pageMenuDemo?.sections ?? []),
    ].filter((s): s is Section => s !== null);
    // `&app_<field>=<value>` sets any app_* page field (e.g. app_menu_depth=top,
    // app_header_style=app); "true"/"false" become booleans.
    const appFields = Object.fromEntries(
      [...new URLSearchParams(window.location.search)]
        .filter(([key]) => key.startsWith("app_"))
        .map(([key, value]) => [key, value === "true" ? true : value === "false" ? false : value]),
    );
    const page = extraSections.length || Object.keys(appFields).length
      ? ({
          ...SAMPLE_PAGE,
          ...(pageMenuDemo?.app ? { app_mode: true } : {}),
          ...appFields,
          sections: [...(SAMPLE_PAGE.sections ?? []), ...extraSections],
        } as unknown as Page)
      : SAMPLE_PAGE;
    storeApiRef.current.getState().setPage(applyAppHarness(page));
    // Dev harness has no auth; flag admin so admin-only chrome (e.g. the
    // Advanced tab) is visible for local inspection.
    useAuthStore.getState().setAdmin(true);
    // Optional `?tab=` deep-link so each sidebar tab can be opened directly
    // (used by the visual-review screenshot pass). Any of the sidebar tab keys:
    // content | pages | sections | blog | design | analytics | settings | advanced.
    const params = new URLSearchParams(window.location.search);
    const tab = params.get("tab");
    if (tab) useUIStore.getState().setActiveTab(tab);
    const slug = params.get("slug");
    if (slug) useUIStore.getState().setPreviewSlug(slug);
    // Optional `?chrome-theme=dark|light` to preview the chrome dark toggle.
    const chromeTheme = params.get("chrome-theme");
    if (chromeTheme === "dark" || chromeTheme === "light") {
      useChromeThemeStore.getState().setChromeTheme(chromeTheme);
    }
    // Optional `?open=<scope>:<groupId>` pre-opens a PanelList group (for the
    // visual-review screenshot pass), e.g. ?open=personalise:Main hero section.
    const open = params.get("open");
    if (open) {
      const idx = open.indexOf(":");
      if (idx > 0) {
        try {
          localStorage.setItem(`editor:panel:${open.slice(0, idx)}:open`, open.slice(idx + 1));
        } catch {
          /* localStorage unavailable */
        }
      }
    }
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
