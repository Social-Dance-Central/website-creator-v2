/**
 * @file DevManagePreview.tsx
 * @description Dev-only harness for the published app's management screen
 * (`/dev/manage`): mounts ManageApp against the editor's sample page with an
 * in-memory fake of the festival project's Auth + REST endpoints, so the
 * sign-in, scan and attendee flows can be eyeballed without a Supabase project
 * or a camera (type a code in the "Or type the wristband code" box). Any
 * emailed code is accepted. Only reachable when `import.meta.env.DEV` is true.
 */
import { useMemo } from "react";
import { ManageApp } from "@/components/public/manage/ManageApp";
import { createOrganizerApi, persistentOrganizerSessionStore } from "@/lib/public/organizer-api";
import { FAKE_MANAGE_URL, fakeManageBackend } from "@/dev/fake-manage-backend";

export default function DevManagePreview() {
  const api = useMemo(() => createOrganizerApi({ url: FAKE_MANAGE_URL, anonKey: "sb_publishable_dev" }, { fetch: fakeManageBackend(), sessionStore: persistentOrganizerSessionStore }), []);
  const page = useMemo(
    () => ({ title: "Dev Fest", app_mode: true, app_name: "Dev Fest", color_primary: "150 60% 35%", color_background: "150 20% 97%", app_backend_url: FAKE_MANAGE_URL, app_backend_anon_key: "sb_publishable_dev" }),
    [],
  );
  return <ManageApp page={page} api={api} />;
}
