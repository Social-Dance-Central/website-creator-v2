/**
 * @file app-mode-export-fixture.ts
 * @description One APP-MODE page for the export tests that must compile the
 * generated project's app-only glue (TEST-REGR-3): `src/pages/Manage.tsx` (only
 * written when the QR code wristbands plugin is ready), the app-mode branches of
 * App.tsx / entry-server / index.html / sw.js, and the schedule + page_menu
 * renderers. Used by export-import-resolution.test.ts (every `@/` import resolves)
 * and generated-project.test.ts (real vite build + SSR + prerender).
 *
 * Every plugin gate is open on purpose: app mode on, a valid festival backend
 * (project-ref URL + publishable key), a valid VAPID public key, Notifications,
 * My schedule and QR code wristbands on, and a festival time zone (bookmark
 * reminders). Values are fabricated test data; nothing here touches a real project.
 */

/** A syntactically valid festival project URL (20-char project ref). */
export const APP_FIXTURE_BACKEND_URL = "https://abcdefghijklmnopqrst.supabase.co";

/** A valid VAPID public key: an uncompressed P-256 point (0x04 + 64 bytes), base64url. */
export const APP_FIXTURE_VAPID_PUBLIC_KEY = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString("base64url");

/**
 * The page record of a festival app with every plugin that ships extra files on.
 * The sections are the minimum that exercises the app-only renderers: a schedule
 * (days, rooms, a category, sessions) and a page_menu.
 */
export function appModePageData(): Record<string, unknown> {
  return {
    id: "app-fixture",
    slug: "app-fixture",
    title: "Festival app fixture",
    default_language: "en",
    canonical_url: "https://app-fixture.example",
    app_mode: true,
    app_name: "Fixture Fest",
    app_timezone: "Europe/Madrid",
    app_notifications: true,
    app_my_schedule: true,
    app_wristbands: true,
    app_backend_url: APP_FIXTURE_BACKEND_URL,
    app_backend_anon_key: "sb_publishable_fixture",
    app_push_public_key: APP_FIXTURE_VAPID_PUBLIC_KEY,
    sections: [
      {
        id: "schedule",
        type: "schedule",
        show: true,
        layout: "full-width",
        label: "Schedule",
        navigation_mode: "page",
        page_slug: "schedule",
        content: {
          days: [
            { id: "fri", label: "Friday", date: "2026-11-27" },
            { id: "sat", label: "Saturday", date: "2026-11-28" },
          ],
          rooms: [
            { id: "main", name: "Main Room" },
            { id: "studio", name: "Studio" },
          ],
          categories: [{ id: "workshop", label: "Workshop", color: "#2563eb" }],
          sessions: [
            { id: "s1", dayId: "fri", title: "Bachata basics", artists: "Ana & Leo", start: "18:00", end: "19:00", roomId: "main", categoryId: "workshop" },
            { id: "s2", dayId: "sat", title: "Sensual footwork", start: "12:00", end: "13:30", roomId: "studio", categoryId: "workshop" },
          ],
        },
      },
      {
        id: "menu",
        type: "page_menu",
        show: true,
        layout: "full-width",
        label: "Menu",
        navigation_mode: "page",
        page_slug: "info",
        content: { source: "__top__", menu_style: "theme" },
      },
    ],
  };
}
