/**
 * @file fake-festival-backend.ts
 * @description In-memory stand-in for a festival project's Auth + REST and the
 * published app's push routes, for the dev editor harness (`?notifications=1` / `?accounts=1`).
 * `installFakeFestivalBackend()` wraps window.fetch for the two fake origins only
 * and returns a restore function that puts the original fetch back; the harness
 * calls it from an effect so the patch never outlives the preview. Any code is
 * accepted at sign-in (as one stable fake user, so the Accounts plugin's sheet can be walked through); announcements (one of each type, schema 10, and two from the
 * house Piroufae, schema 25: one to everyone, one to its members only) and published live scores persist
 * while installed, and a read without a session (the published app's inbox) gets only the
 * published ones not for one house only, as row-level security would serve them. Schema 14: "Ticket list"
 * gets an import report (a dry run changes nothing), and the signed-in account's
 * festival pass is a Full pass in team Piroufae (the sample team with artwork) with a public profile to switch and
 * edit (schema 16), and the other tickets bought with its email to give to friends (schema 18). Dev-only;
 * never imported by product code.
 */

export const FAKE_BACKEND_URL = "https://abcdefghijklmnopqrst.supabase.co";
export const FAKE_APP_ORIGIN = "https://app.festival.test";
/** The stable id every fake sign-in answers with (the Accounts plugin needs a user id). */
export const FAKE_USER_ID = "00000000-0000-4000-8000-000000000001";
/** Shaped like a VAPID public key (65-byte point, base64url): enough for the editor's checks. */
export const FAKE_PUSH_PUBLIC_KEY = "B" + "A".repeat(86);

/** How the demo survey stands on the fake backend (`/dev/app?survey=live&survey_state=…`). */
export type FakeSurveyState = "open" | "closed" | "full" | "stale";

/**
 * Wrap window.fetch with the fake backend (the two fake origins only; every other
 * request goes to the real fetch). Returns a restore function that puts the fetch
 * that was in place before back, unless something else has wrapped it since.
 */

export function installFakeFestivalBackend(options: { surveyState?: FakeSurveyState } = {}): () => void {
  const surveyState = options.surveyState ?? "open";
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
  const announcements: Array<Record<string, unknown>> = [
    { id: "n6", kind: "team", team: "Piroufae", team_color: "#1FAF7B", team_only: true, title: "Meet at the bar", body: "Battle warm-up in 15 minutes, by the bar.", url: null, publish_at: ago(60_000), created_at: ago(60_000), sent_at: ago(60_000), announcement_deliveries: { sent: 31, failed: 0, finished_at: ago(50_000) } },
    { id: "n5", kind: "team", team: "Piroufae", team_color: "#1FAF7B", team_only: false, title: "Piroufae take the lead", body: "145 points after round 2. Can anyone catch them?", url: "/", publish_at: ago(2 * 60_000), created_at: ago(2 * 60_000), sent_at: ago(2 * 60_000), announcement_deliveries: { sent: 118, failed: 0, finished_at: ago(100_000) } },
    { id: "n4", kind: "urgent", title: "Room 3 is closed this afternoon", body: "Water leak. Workshops from Room 3 move to Room 1; the schedule is updated.", url: null, publish_at: ago(4 * 60_000), created_at: ago(4 * 60_000), sent_at: ago(4 * 60_000), announcement_deliveries: { sent: 118, failed: 0, finished_at: ago(3 * 60_000) } },
    { id: "n3", kind: "schedule", title: "Musicality lab starts at 20:00", body: "Daniel & Desirée start 10 minutes later.", url: "/workshops", publish_at: ago(35 * 60_000), created_at: ago(35 * 60_000), sent_at: ago(35 * 60_000), announcement_deliveries: { sent: 117, failed: 1, finished_at: ago(34 * 60_000) } },
    { id: "n1", kind: "info", title: "Doors open at 18:00", body: "Registration is on the first floor.", url: null, publish_at: ago(3600_000), created_at: ago(3600_000), sent_at: ago(3500_000), announcement_deliveries: { sent: 118, failed: 2, finished_at: ago(3490_000) } },
    { id: "n2", kind: "info", title: "Secret afterparty", body: "Room 2, after the show.", url: "/schedule", publish_at: new Date(Date.now() + 86400_000).toISOString(), created_at: new Date().toISOString(), sent_at: null, announcement_deliveries: null },
  ];
  let subscribers = 120;
  const liveScores = new Map<string, number>();
  let liveScoresAt: string | null = null;
  let stale = 2;
  const importedTickets = new Set<string>();
  let passChoice: string | null = "p2";
  const profile = { profile_public: false, public_name: null as string | null, instagram: null as string | null, points: 12 };
  const passCandidates = [
    { attendee_id: "p1", name: "Alex Smith", ticket_types: ["Full pass"] },
    { attendee_id: "p2", name: "Maria Garcia", ticket_types: ["Full pass", "Party add-on"] },
  ];
  // Schema 18: the other tickets bought with the same email; one friend is already in the app.
  const friendEmails = new Map<string, string | null>([["p3", "sam@festival.test"]]);
  const friendTickets = () => [
    ...passCandidates.filter((c) => c.attendee_id !== passChoice),
    { attendee_id: "p3", name: "Sam Lee", ticket_types: ["Full pass"] },
    { attendee_id: "p4", name: "Uma Rivera", ticket_types: ["Battle pass"] },
  ].map((f) => ({ ...f, email: friendEmails.get(f.attendee_id) ?? null, in_app: f.attendee_id === "p3" }));
  const passState = (newLink: boolean) => {
    const chosen = passCandidates.find((c) => c.attendee_id === passChoice);
    return {
      pass: chosen
        ? { attendee_id: chosen.attendee_id, ref: "K7QX3M9", name: chosen.name, kind: "ticket", team: "Piroufae", wristband_id: null, checked_in_at: null, link_method: "email_auto", linked_at: new Date().toISOString(),
            ...profile,
            tickets: chosen.ticket_types.slice(0, 1).map((ticket_type, i) => ({ source: "tickettailor", external_id: `TT-10${String(i)}`, ticket_type, pass_kind: "Full pass", status: "valid" })) }
        : null,
      candidates: chosen ? [] : passCandidates,
      new_link: newLink,
    };
  };
  // Each session's own submission result (keyed by its bearer token), as survey_submissions keeps it.
  const surveySubmissions = new Map<string, { team: string | null; points: number }>();
  const previousFetch = window.fetch;
  const realFetch = previousFetch.bind(window);
  const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
  const fakeFetch: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (!url.startsWith(FAKE_BACKEND_URL) && !url.startsWith(FAKE_APP_ORIGIN)) return realFetch(input, init);
    await new Promise((r) => setTimeout(r, 300));
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    // The anonymous session the app opens for a visitor who never signed in.
    if (url.includes("/auth/v1/signup")) return json({ access_token: "dev-anon", refresh_token: "dev-anon", expires_in: 3600, user: { id: "dev-anon-user" } });
    if (url.includes("/auth/v1/otp")) return json({});
    if (url.includes("/auth/v1/verify")) return json({ access_token: "dev", refresh_token: "dev", expires_in: 3600, user: { id: FAKE_USER_ID, email: body.email, user_metadata: {} } });
    if (url.includes("/auth/v1/logout")) return json({});
    // The new account's display name (Accounts plugin sheet).
    if (url.includes("/auth/v1/user")) return json({ id: FAKE_USER_ID, email: "dancer@festival.test", user_metadata: (body.data ?? {}) as Record<string, unknown> });
    // The attendee account sign-in checks the new session is not an organizer one.
    if (url.includes("/rest/v1/rpc/is_app_organizer")) return json(false);
    if (url.includes("/rest/v1/rpc/organizer_push_stats")) return json([{ subscribers, stale }]);
    if (url.includes("/rest/v1/rpc/import_tickets")) {
      const rows = (Array.isArray(body.p_rows) ? body.p_rows : []) as { external_id?: string; holder_email?: string | null; status?: string }[];
      const ids = rows.map((r) => r.external_id ?? "").filter(Boolean);
      const fresh = ids.filter((id) => !importedTickets.has(id));
      if (body.p_dry_run !== true) for (const id of ids) importedTickets.add(id);
      return json({
        import_id: body.p_dry_run === true ? null : "imp-dev", dry_run: body.p_dry_run === true, rows: rows.length, people_created: Math.max(0, fresh.length - 1),
        tickets_new: fresh.length, tickets_grouped: fresh.length > 1 ? 1 : 0, tickets_updated: 0, tickets_unchanged: ids.length - fresh.length,
        tickets_voided: rows.filter((r) => r.status === "void").length, tickets_revived: 0, tickets_missing_now: 0, tickets_missing_total: 0,
        emails_changed: 0, bad_emails: 0, accounts_linked: rows.some((r) => r.holder_email) ? 1 : 0, accounts_ambiguous: 0, skipped: 0, skipped_rows: [],
      });
    }
    // Surveys (schemas 40–42): the attendee is on the Piroufae with a pass; one submission per session.
    // An anonymous visitor (token "dev-anon") answers without earning the point. A closed or full
    // survey (`survey_state`) reads as such and refuses answers, as submit_survey does; a "stale" one
    // reads open but refuses every answer as not matching the published survey (`stale_answers`,
    // schema 42), and empty answers are `bad_answers`. Status and a repeat submit answer with that
    // session's own stored result (team and points), never a default.
    const authorization = new Headers(init?.headers).get("Authorization") ?? "";
    const anonymousCaller = authorization === "Bearer dev-anon";
    const priorSurvey = surveySubmissions.get(authorization);
    if (url.includes("/rest/v1/rpc/survey_status")) {
      if (priorSurvey) return json({ status: "submitted", ...priorSurvey });
      return json(surveyState === "open" || surveyState === "stale" ? { status: "open", team: null, points: 1 } : { status: surveyState, team: null, points: 0 });
    }
    if (url.includes("/rest/v1/rpc/submit_survey")) {
      if (priorSurvey) return json({ status: "already", ...priorSurvey, counted: priorSurvey.points > 0 });
      if (surveyState === "closed" || surveyState === "full") return json({ code: "22023", message: `survey_${surveyState}` }, 400);
      const answers = body.p_answers;
      if (typeof answers !== "object" || answers === null || Object.keys(answers).length === 0) return json({ code: "22023", message: "bad_answers" }, 400);
      if (surveyState === "stale") return json({ code: "22023", message: "stale_answers" }, 400);
      const stored = anonymousCaller ? { team: null, points: 0 } : { team: "Piroufae", points: 1 };
      surveySubmissions.set(authorization, stored);
      return json({ status: "submitted", ...stored, counted: stored.points > 0 });
    }
    if (url.includes("/rest/v1/rpc/my_festival_pass")) return json(passState(false));
    if (url.includes("/rest/v1/rpc/choose_my_ticket")) {
      passChoice = typeof body.p_attendee_id === "string" ? body.p_attendee_id : null;
      return json(passState(true));
    }
    if (url.includes("/rest/v1/rpc/my_friend_tickets")) return json(passChoice ? friendTickets() : []);
    if (url.includes("/rest/v1/rpc/set_friend_ticket_email")) {
      const email = (typeof body.p_email === "string" ? body.p_email : "").trim().toLowerCase();
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ code: "22023", message: "bad_email" }, 400);
      if (email === "dancer@festival.test") return json({ code: "22023", message: "own_email" }, 400);
      friendEmails.set(String(body.p_attendee_id), email || null);
      return json(friendTickets());
    }
    if (url.includes("/rest/v1/rpc/update_my_profile")) {
      const handle = (typeof body.p_instagram === "string" ? body.p_instagram : "").trim().replace(/^@/, "");
      if (handle && !/^[A-Za-z0-9._]{1,30}$/.test(handle)) return json({ code: "22023", message: "bad_instagram" }, 400);
      if (typeof body.p_public === "boolean") profile.profile_public = body.p_public;
      profile.public_name = (typeof body.p_name === "string" ? body.p_name : "").trim() || null;
      profile.instagram = handle || null;
      return json(passState(false));
    }
    // Teams & scores → "Publish scores" with a backend (organizer-api publishLiveScores): schema 13's one call.
    if (url.includes("/rest/v1/rpc/publish_live_scores")) {
      liveScores.clear();
      for (const [team, points] of Object.entries((body.points ?? {}) as Record<string, number>)) liveScores.set(team, points);
      liveScoresAt = new Date().toISOString();
      return json(liveScoresAt);
    }
    if (url.includes("/rest/v1/live_scores_meta")) {
      if (method === "POST") liveScoresAt = new Date().toISOString();
      if (method === "DELETE") liveScoresAt = null;
      return method === "POST" ? json([{ updated_at: liveScoresAt }], 201) : method === "GET" ? json(liveScoresAt ? [{ updated_at: liveScoresAt }] : []) : new Response(null, { status: 204 });
    }
    if (url.includes("/rest/v1/live_scores")) {
      const rows: unknown = method === "POST" && typeof init?.body === "string" ? JSON.parse(init.body) : null;
      if (Array.isArray(rows)) {
        for (const row of rows as { team_id: string; points: number }[]) liveScores.set(row.team_id, row.points);
      }
      return method === "GET" ? json([...liveScores].map(([team_id, points]) => ({ team_id, points }))) : new Response(null, { status: 204 });
    }
    if (url.includes("/rest/v1/announcements")) {
      const idMatch = /id=eq\.([^&]+)/.exec(url);
      if (method === "POST") {
        const row = { id: `n${String(announcements.length + 1)}`, kind: body.kind ?? "info", team: body.team ?? null, team_color: body.team_color ?? null, team_only: body.team_only === true, title: body.title, body: body.body ?? null, url: body.url ?? null, publish_at: body.publish_at ?? new Date().toISOString(), created_at: new Date().toISOString(), sent_at: null, announcement_deliveries: null };
        announcements.unshift(row);
        return json([row]);
      }
      if (method === "DELETE" && idMatch) {
        const i = announcements.findIndex((a) => a.id === decodeURIComponent(idMatch[1] ?? ""));
        if (i >= 0) announcements.splice(i, 1);
        return new Response(null, { status: 204 });
      }
      const newestFirst = [...announcements].sort((a, b) => String(b.publish_at).localeCompare(String(a.publish_at)));
      // No session (the app's inbox, anon key only): row-level security serves published ones only.
      const anon = !new Headers(init?.headers).has("Authorization");
      return json(anon ? newestFirst.filter((a) => String(a.publish_at) <= new Date().toISOString() && a.team_only !== true) : newestFirst);
    }
    if (url.endsWith("/api/v1/announcements/dispatch")) {
      const due = announcements.filter((a) => !a.sent_at && new Date(String(a.publish_at)).getTime() <= Date.now());
      const results = due.map((a) => { a.sent_at = new Date().toISOString(); a.announcement_deliveries = { sent: subscribers - stale, failed: stale, finished_at: a.sent_at }; return { id: a.id, sent: subscribers - stale, failed: stale }; });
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
  window.fetch = fakeFetch;
  return () => {
    if (window.fetch === fakeFetch) window.fetch = previousFetch;
  };
}
