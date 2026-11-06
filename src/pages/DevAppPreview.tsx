/**
 * @file DevAppPreview.tsx
 * @description DEV-ONLY harness for the PUBLISHED festival app's home screen
 * (`/dev/app`): mounts PublicLanding (not the editor preview, so the Notifications
 * plugin really runs: bell, unread badge, announcements inbox with its push row, the
 * "new announcement" banner and the in-app reminder fallback) on the `?app=1` sample
 * against the fake festival backend, which is installed before the first render and
 * restored on unmount. `?app=1` is implied; add `&notifications=1` for the plugin, `&accounts=1` for the Accounts plugin (account button and
 * sign-in sheet; any emailed code signs in) and
 * `&reminder_in=N` to bookmark a session starting in N minutes. `&fresh=1` forgets this
 * browser's inbox markers, shown reminders and attendee sign-in first, so the badge and banner show again.
 * Gated behind `import.meta.env.DEV` in App.tsx; never reachable in production.
 */
import { useLayoutEffect, useState } from "react";
import { PublicLanding } from "@/components/public/PublicLanding";
import { installFakeFestivalBackend } from "@/dev/fake-festival-backend";
import { SAMPLE_PAGE } from "@/dev/fixtures/sample-page";
import { applyAppHarness } from "@/dev/fixtures/app-harness";
import { removeStorageItemsWithPrefix, writeStorageString } from "@/lib/storage";
import type { Page } from "@/types";

export default function DevAppPreview() {
  const [page] = useState<Page>(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("app")) {
      url.searchParams.set("app", "1");
      window.history.replaceState(null, "", url.pathname + url.search);
    }
    if (url.searchParams.has("fresh")) {
      for (const prefix of ["sdc-inbox-", "sdc-reminders-shown:", "notification-banner-done", "sdc-attendee-"]) removeStorageItemsWithPrefix(prefix);
    }
    if (url.searchParams.has("reminder_in")) writeStorageString("schedule-bookmarks:app-schedule", JSON.stringify(["soon"]));
    return applyAppHarness(SAMPLE_PAGE);
  });
  const query = new URLSearchParams(window.location.search);
  const fake = query.has("notifications") || query.has("accounts");
  const [ready, setReady] = useState(!fake);
  useLayoutEffect(() => {
    if (!fake) return;
    const restore = installFakeFestivalBackend();
    setReady(true);
    return restore;
  }, [fake]);
  return ready ? <PublicLanding page={page} /> : null;
}
