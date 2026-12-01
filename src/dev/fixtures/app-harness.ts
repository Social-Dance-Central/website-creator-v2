/**
 * @file app-harness.ts
 * @description `?app=1` fixture for the dev editor harness: turns the sample page
 * into a festival app (menu pages, a scored Schedule, social links) and applies the
 * `&lang=`, `&dark=`, `&friday=` and `?notifications=1` / `?accounts=1` knobs. Pure:
 * it only builds the page; the fake festival backend that `?notifications=1` needs
 * is installed separately by the harness (see fake-festival-backend.ts). Dev-only
 * fixture; never imported by product code.
 */

import type { Page, Section } from "@/types";
import { FAKE_APP_ORIGIN, FAKE_BACKEND_URL, FAKE_PUSH_PUBLIC_KEY } from "@/dev/fake-festival-backend";
import { buildSurveyDemo } from "@/dev/fixtures/survey-demo";

/**
 * App-mode harness: append `?app=1` to turn the sample into a festival app with
 * Teams & scores on — five menu pages (one external), a Workshops page holding a
 * Schedule with three scored teams and two days of sessions (bookmark them to try
 * the My schedule share image), and an email link in the compact footer.
 * `&friday=N` adds N extra Friday sessions (a stress case for a long day).
 */
export function applyAppHarness(page: Page): Page {
  if (typeof window === "undefined") return page;
  if (new URLSearchParams(window.location.search).get("app") == null) return page;
  const search = new URLSearchParams(window.location.search);
  const extraFriday = Math.min(80, Math.max(0, Number(search.get("friday")) || 0));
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
          { id: "pir", name: "Piroufae", fullName: "The Piroufae Collective", color: "#1FAF7B", points: 145, groupUrl: "https://chat.whatsapp.com/DevHarnessDemo123", background: "/branding/sdc-banner.jpg", emblem: "/branding/sdc-symbol.png" },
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
      },
    } as unknown as Section,
    node("battles", "Battles & Challenges", 2),
    node("health", "Physio, Health & Safety", 3),
    node("merch", "Buy Merch", 4, { navigation_mode: "external", content: { external_url: "https://example.com/merch" } }),
    node("venue", "Venue", 5),
    // `&survey=1`: a Feedback page with a Survey section (survey-demo.ts).
    ...(search.get("survey") != null ? buildSurveyDemo() : []),
  ];
  // `?notifications=1`: the Notifications plugin pointed at the fake festival backend
  // (installed by the harness, see fake-festival-backend.ts) so the Notifications
  // tab can be driven end to end.
  const notifications = search.get("notifications") != null;
  // `?accounts=1`: the Accounts plugin (sign-in sheet, account button) against the same fake backend; it
  // works with or without `&notifications=1`. Any emailed code signs in as a stable fake user.
  const accounts = search.get("accounts") != null;
  // `&reminder_in=N` (with `?notifications=1`): Friday becomes today in the browser's time
  // zone (the festival zone) and a "Soon" session starts N minutes from now, so the
  // session reminder (push, or the in-app fallback) can be looked at. The /dev/app
  // harness also bookmarks it.
  const reminderIn = search.get("reminder_in");
  let reminderFields: Record<string, unknown> = {};
  if (notifications && reminderIn !== null) {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const start = new Date(Date.now() + Math.max(1, Number(reminderIn) || 5) * 60_000);
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
        .formatToParts(start)
        .map((p) => [p.type, p.value]),
    );
    const schedule = sections.find((s) => s.id === "app-schedule");
    const content = schedule?.content as { days: { id: string; date?: string }[]; sessions: unknown[] } | undefined;
    if (content) {
      content.days = content.days.map((d) => (d.id === "fri" ? { ...d, date: `${parts.year ?? ""}-${parts.month ?? ""}-${parts.day ?? ""}` } : d));
      content.sessions = [
        { id: "soon", dayId: "fri", title: "Bachata footwork with Ana & Leo", artists: "Ana & Leo", start: `${parts.hour ?? ""}:${parts.minute ?? ""}`, roomId: "r2", categoryId: "ws", levelId: "open" },
        ...content.sessions,
      ];
    }
    reminderFields = { app_timezone: timeZone };
  }
  return {
    ...page,
    ...reminderFields,
    app_mode: true,
    app_teams: true,
    ...(accounts ? { app_accounts: true } : {}),
    ...(notifications ? { app_notifications: true } : {}),
    ...(notifications || accounts
      ? {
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
    // Page titles glow, as a festival app usually has them (the sheet titles follow).
    app_title_glow: true,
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
