/**
 * @file survey-demo.ts
 * @description `&survey=1` (with `?app=1`) for the dev harnesses: a "Feedback" page holding a
 * Survey section with every question kind — single and multiple choice (with "Other" and a
 * maximum), a 1–5 rating, a rating matrix with N/A, a 0–10 NPS score, free text — and a
 * conditional question. `/dev/editor?app=1&survey=1&slug=feedback` previews it;
 * `/dev/app?survey=live` shows it alone (the app harness has no sub-page routes) and answers it
 * without signing in against the fake festival backend (anonymous session, survey_status /
 * submit_survey);
 * `/dev/manage` shows a made-up report.
 * Dev-only fixture; never imported by product code. All content is fictional.
 */

import type { Section } from "@/types";

export const DEMO_SURVEY_CONTENT = {
  survey_id: "demo-feedback",
  title: "Help us shape the next edition!",
  intro: "We would love to hear about your experience.\n\nThis anonymous survey takes about 3 minutes.",
  closing_title: "Thank you!",
  closing: "Your feedback helps us make the next festival even better.",
  reward_note: "+{points} point for {team}, counted towards next year!",
  points: 1,
  steps: [
    {
      id: "about",
      title: "About you",
      questions: [
        { id: "first-time", type: "single", label: "Was this your first time at the festival?", required: true, options: [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }] },
        {
          id: "heard", type: "multiple", label: "How did you hear about us?", max: 2,
          options: [{ id: "instagram", label: "Instagram" }, { id: "friends", label: "Friends" }, { id: "artists", label: "Artists" }, { id: "other", label: "Other", other: true }],
        },
      ],
    },
    {
      id: "experience",
      title: "Overall experience",
      questions: [
        { id: "overall", type: "rating", label: "How would you rate your overall experience?", required: true, scale: "quality" },
        {
          id: "aspects", type: "matrix", label: "How satisfied were you with the following aspects?", required: true, allow_na: true, scale: "satisfaction",
          items: [{ id: "teaching", label: "Quality of teaching" }, { id: "music", label: "Music selection" }, { id: "venue", label: "Venue" }],
        },
        { id: "recommend", type: "nps", label: "How likely are you to recommend the festival to a friend?", required: true },
      ],
    },
    {
      id: "app",
      title: "Web app",
      questions: [
        { id: "used-app", type: "single", label: "Did you use the web app?", required: true, options: [{ id: "regularly", label: "Yes, regularly" }, { id: "occasionally", label: "Yes, occasionally" }, { id: "no", label: "No" }] },
        { id: "app-ease", type: "rating", label: "How easy was it to navigate the app?", required: true, scale: "ease", show_if: { question: "used-app", any_of: ["regularly", "occasionally"] } },
        { id: "ideas", type: "text", label: "What could we improve or add?" },
      ],
    },
  ],
};

/** The Feedback page node and its survey section (home of `?slug=feedback`). */
export function buildSurveyDemo(): Section[] {
  return [
    { id: "feedback", type: "metadata", label: "Feedback", show: true, sort_order: 6, layout: "card", navigation_mode: "page", page_slug: "feedback", content: {} } as unknown as Section,
    {
      id: "app-survey", type: "survey", label: "Feedback survey", show: true, show_title: false, sort_order: 7, layout: "card",
      navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: "feedback", content: DEMO_SURVEY_CONTENT,
    } as unknown as Section,
  ];
}

/** A made-up report for `/dev/manage` (fictional answers). */
export function demoSurveyReport(): unknown[] {
  const pick = <T,>(list: readonly T[], i: number): T => list[i % list.length] as T;
  const responses = Array.from({ length: 23 }, (_, i) => ({
    "first-time": pick(["yes", "no", "no"], i),
    ...(i % 3 === 0 ? {} : { heard: i % 4 === 0 ? ["instagram", "other"] : [pick(["instagram", "friends", "artists"], i)] }),
    ...(i % 4 === 0 && i % 3 !== 0 ? { heard__other: "A poster at my dance school" } : {}),
    overall: pick([5, 4, 5, 3, 4], i),
    aspects: { teaching: pick([5, 4, 4], i), music: pick([5, "na", 3, 4], i), venue: pick([3, 4, 2, 5], i) },
    recommend: pick([10, 9, 8, 6, 10, 9, 3], i),
    "used-app": pick(["regularly", "occasionally", "no"], i),
    ...(i % 3 === 2 ? {} : { "app-ease": pick([4, 5, 3], i) }),
    ...(i % 5 === 0 ? { ideas: "More social dancing time, please!" } : {}),
  }));
  return [{
    survey_id: "demo-feedback",
    title: "Help us shape the next edition!",
    points: 1,
    open: true,
    definition: { steps: DEMO_SURVEY_CONTENT.steps },
    submissions: responses.length,
    counted: 22,
    teams: [{ team: "Piroufae", submissions: 9, points: 9 }, { team: "Eledancers", submissions: 8, points: 8 }, { team: "Spinvokers", submissions: 5, points: 5 }, { team: null, submissions: 1, points: 1 }],
    responses,
  }];
}
