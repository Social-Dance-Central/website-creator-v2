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
 * `&survey=live` shows only the demo Survey section, answerable without signing in (anonymous
 * session; survey_status, submit_survey) against the fake backend, since this harness has
 * no sub-page routes; `&survey_state=closed|full|stale` makes that survey closed (as published), full
 * (5000 responses, schema 42) or refuse every answer as stale (`stale_answers`, schema 42).
 * Gated behind `import.meta.env.DEV` in App.tsx; never reachable in production.
 */
import { useLayoutEffect, useState } from "react";
import { PublicLanding } from "@/components/public/PublicLanding";
import { FAKE_BACKEND_URL, installFakeFestivalBackend, type FakeSurveyState } from "@/dev/fake-festival-backend";
import { DEMO_SURVEY_CONTENT } from "@/dev/fixtures/survey-demo";
import SurveySection from "@/components/public/sections/SurveySection";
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
  const surveyLive = query.get("survey") === "live";
  const surveyStateParam = query.get("survey_state");
  const surveyState: FakeSurveyState = surveyStateParam === "closed" || surveyStateParam === "full" || surveyStateParam === "stale" ? surveyStateParam : "open";
  const fake = query.has("notifications") || query.has("accounts") || surveyLive;
  const [ready, setReady] = useState(!fake);
  useLayoutEffect(() => {
    if (!fake) return;
    const restore = installFakeFestivalBackend({ surveyState });
    setReady(true);
    return restore;
  }, [fake, surveyState]);
  if (ready && surveyLive) {
    return (
      <div
        className="min-h-screen px-4 py-10"
        style={{ background: "#0B1020", color: "#F1F5F9", ["--accent" as string]: "#F472B6", ["--heading-color" as string]: "#F1F5F9" }}
      >
        <SurveySection
          surveyId={DEMO_SURVEY_CONTENT.survey_id}
          steps={DEMO_SURVEY_CONTENT.steps}
          title={DEMO_SURVEY_CONTENT.title}
          intro={DEMO_SURVEY_CONTENT.intro}
          closingTitle={DEMO_SURVEY_CONTENT.closing_title}
          closing={DEMO_SURVEY_CONTENT.closing}
          rewardNote={DEMO_SURVEY_CONTENT.reward_note}
          points={DEMO_SURVEY_CONTENT.points}
          open={surveyState !== "closed"}
          backend={{ url: FAKE_BACKEND_URL, anonKey: "sb_publishable_dev-harness" }}
          accountsEnabled
        />
      </div>
    );
  }
  return ready ? <PublicLanding page={page} /> : null;
}
