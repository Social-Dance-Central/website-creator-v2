/**
 * @file DevManagePreview.tsx
 * @description Dev-only harness for the published app's management screen
 * (`/dev/manage`): mounts ManageApp against the editor's sample page with an
 * in-memory fake of the festival project's Auth + REST endpoints, so the
 * sign-in, scan and attendee flows can be eyeballed without a Supabase project
 * or a camera (type a code in the "Or type a wristband or ticket code" box). Any
 * emailed code is accepted; `?role=door|score` signs in as that team role, `&dark=1` applies a
 * dark festival theme. The page has a schedule of today with three rooms for the points scanner
 * (two open now, one later), and the teams with their house colours (the person's team shows in
 * it). Only reachable when
 * `import.meta.env.DEV` is true.
 */
import { useMemo } from "react";
import { ManageApp } from "@/components/public/manage/ManageApp";
import { createOrganizerApi, persistentOrganizerSessionStore } from "@/lib/public/organizer-api";
import { FAKE_MANAGE_URL, fakeManageBackend } from "@/dev/fake-manage-backend";
import { festivalDate } from "@shared/session-reminders";
import type { Page } from "@/types";

/** Today's classes: Room A and Room B started 5 minutes ago (points open), Room C in two hours (closed). */
function devSchedule() {
  const now = new Date();
  // Local "HH:MM" `minutes` from now, on a 5-minute step.
  const at = (minutes: number) => {
    const t = new Date(Math.floor((now.getTime() + minutes * 60_000) / 300_000) * 300_000);
    return `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
  };
  return {
    id: "dev-schedule",
    type: "schedule",
    show: true,
    sort_order: 0,
    content: {
      days: [{ id: "today", label: "Today", date: festivalDate(now) }],
      rooms: [{ id: "a", name: "Room A" }, { id: "b", name: "Room B" }, { id: "c", name: "Room C" }],
      teams: [
        { id: "piroufae", name: "Piroufae", color: "#22C55E" },
        { id: "spinvokers", name: "Spinvokers", color: "#3B82F6" },
        { id: "eledancers", name: "Eledancers", color: "#F59E0B" },
      ],
      sessions: [
        { id: "a1", dayId: "today", roomId: "a", artists: "Ola & Tiago", title: "Bachata sensual", start: at(-5), end: at(55) },
        { id: "a2", dayId: "today", roomId: "a", artists: "Mia", title: "Styling", start: at(55), end: at(115) },
        { id: "b1", dayId: "today", roomId: "b", artists: "Leo & Sara", title: "Salsa on1", start: at(-5), end: at(55) },
        { id: "c1", dayId: "today", roomId: "c", artists: "Ana", title: "Zouk flow", start: at(120), end: at(180) },
      ],
    },
  };
}

export default function DevManagePreview() {
  // `?role=door` signs in as door (the entrance), `?role=score` as score (the points scanner),
  // `?role=door_score` as both (schema 29), else an admin.
  const api = useMemo(() => {
    const param = new URLSearchParams(window.location.search).get("role");
    const role = param === "door" || param === "score" || param === "door_score" ? param : "admin";
    return createOrganizerApi({ url: FAKE_MANAGE_URL, anonKey: "sb_publishable_dev" }, { fetch: fakeManageBackend({ role }), sessionStore: persistentOrganizerSessionStore });
  }, []);
  const page = useMemo(
    () => ({
      title: "Dev Fest",
      app_mode: true,
      app_name: "Dev Fest",
      ...(new URLSearchParams(window.location.search).get("dark") != null
        ? { color_primary: "#F97316", color_background: "#0B0F1E", color_text: "#F1F5F9", color_card: "#151B2E" }
        : { color_primary: "150 60% 35%", color_background: "150 20% 97%" }),
      app_backend_url: FAKE_MANAGE_URL,
      app_backend_anon_key: "sb_publishable_dev",
      sections: [devSchedule()],
    }) as unknown as Partial<Page>,
    [],
  );
  return <ManageApp page={page} api={api} />;
}
