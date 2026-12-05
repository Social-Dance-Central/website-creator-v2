import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  LIVE_SCORE_POINTS_MAX,
  LIVE_SCORE_TEAMS_MAX,
  ORGANIZER_SESSION_KEY,
  OrganizerApiError,
  organizerSessionKey,
  appBackendFromPage,
  createMemoryOrganizerSessionStore,
  createOrganizerApi as createApi,
  persistentOrganizerSessionStore,
  forgetOrganizerSessions,
  loadOrganizerSession,
  saveOrganizerSession,
  type Attendee,
} from "../organizer-api";
import { wristbandCheckChar } from "../wristband-id";

const URL_ = "https://abcdefghijklmnopqrst.supabase.co";
const backend = { url: URL_, anonKey: "sb_publishable_anon" };
const ID = "7K3M9QX" + wristbandCheckChar("7K3M9QX");
const NOW = 1_700_000_000_000;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const href = (input: string | URL | Request): string => (input instanceof Request ? input.url : input.toString());
type Call = { url: string; init: { method?: string; body?: string; headers: Record<string, string> } };

function attendee(over: Partial<Attendee> = {}): Attendee {
  return { id: "a1", name: "Ana", email: null, ticket_id: "TT-1", wristband_id: null, profile_public: true, photo_url: null, bio: null, instagram: null, website: null, notes: null, wristband_attached_at: null, updated_at: "2026-10-30T00:00:00Z", ...over };
}

function fetchMock(handler: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const call = { url: href(input), init: { method: init?.method, body: typeof init?.body === "string" ? init.body : undefined, headers: (init?.headers ?? {}) as Record<string, string> } };
    calls.push(call);
    return handler(call);
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

/** The EDITOR's client (it opts in to the persistent store); the module default is memory. */
const createOrganizerApi = (b: typeof backend, deps: Parameters<typeof createApi>[1] = {}) =>
  createApi(b, { sessionStore: persistentOrganizerSessionStore, ...deps });

const KEY = organizerSessionKey(URL_);
function signedIn(expiresAt = Math.floor(Date.now() / 1000) + 3600) {
  saveOrganizerSession({ accessToken: "tok", refreshToken: "ref", expiresAt, email: "org@fest.test" }, KEY);
}

beforeEach(() => {
  localStorage.clear();
});

describe("appBackendFromPage / session storage", () => {
  it("reads the public backend from the page and tolerates missing values", () => {
    expect(appBackendFromPage({ app_backend_url: URL_ + "/", app_backend_anon_key: " sb_publishable_anon " })).toEqual({ url: URL_, anonKey: "sb_publishable_anon" });
    expect(appBackendFromPage({ app_backend_url: URL_ })).toBeNull();
    expect(appBackendFromPage({})).toBeNull();
  });

  it("accepts only a valid backend: the same check as the export and the editor (resolveAppBackendConfig, Q4)", () => {
    // Not a hosted Supabase project URL.
    expect(appBackendFromPage({ app_backend_url: "https://example.com", app_backend_anon_key: "sb_publishable_anon" })).toBeNull();
    expect(appBackendFromPage({ app_backend_url: "http://abcdefghijklmnopqrst.supabase.co", app_backend_anon_key: "sb_publishable_anon" })).toBeNull();
    expect(appBackendFromPage({ app_backend_url: URL_ + "/rest/v1", app_backend_anon_key: "sb_publishable_anon" })).toBeNull();
    // Not a publishable key (a secret key, or an unclassifiable value).
    expect(appBackendFromPage({ app_backend_url: URL_, app_backend_anon_key: "sb_secret_abc" })).toBeNull();
    expect(appBackendFromPage({ app_backend_url: URL_, app_backend_anon_key: "k" })).toBeNull();
  });

  it("accepts the local Supabase CLI gateway only in a Vite dev build", () => {
    const local = { app_backend_url: "http://127.0.0.1:54321", app_backend_anon_key: "sb_publishable_anon" };
    expect(appBackendFromPage(local)).toEqual(import.meta.env.DEV ? { url: "http://127.0.0.1:54321", anonKey: "sb_publishable_anon" } : null);
    vi.stubEnv("DEV", false);
    try {
      expect(appBackendFromPage(local)).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("keeps one session per festival project", () => {
    expect(organizerSessionKey("https://abcdefghijklmnopqrst.supabase.co")).toBe("sdc-organizer-session:abcdefghijklmnopqrst.supabase.co");
    signedIn(123);
    expect(loadOrganizerSession(organizerSessionKey("https://otherprojectrefxxxxxx.supabase.co"))).toBeNull();
  });

  it("round-trips the session and ignores garbage", () => {
    expect(loadOrganizerSession()).toBeNull();
    saveOrganizerSession({ accessToken: "tok", refreshToken: "ref", expiresAt: 123, email: "org@fest.test" });
    expect(loadOrganizerSession()).toEqual({ accessToken: "tok", refreshToken: "ref", expiresAt: 123, email: "org@fest.test" });
    localStorage.setItem(ORGANIZER_SESSION_KEY, "{not json");
    expect(loadOrganizerSession()).toBeNull();
    localStorage.setItem(ORGANIZER_SESSION_KEY, JSON.stringify({ accessToken: 1 }));
    expect(loadOrganizerSession()).toBeNull();
    saveOrganizerSession(null);
    expect(localStorage.getItem(ORGANIZER_SESSION_KEY)).toBeNull();
  });
});

describe("session store", () => {
  const verifyAndRefresh = () => fetchMock(({ url }) => {
    if (url.endsWith("/auth/v1/otp")) return json({});
    if (url.endsWith("/auth/v1/verify")) return json({ access_token: "at", refresh_token: "rt", expires_in: 30, user: { email: "org@fest.test" } });
    if (url.includes("grant_type=refresh_token")) return json({ access_token: "fresh", refresh_token: "rt2", expires_in: 3600 });
    if (url.includes("/rest/v1/attendees")) return json([]);
    if (url.includes("/auth/v1/logout")) return json({});
    throw new Error("unexpected " + url);
  });

  it("defaults to a MEMORY store: without an explicit store nothing reaches localStorage and a reload is signed out", async () => {
    sessionStorage.clear();
    const api = createApi(backend, { fetch: verifyAndRefresh().fn, now: () => NOW });
    await api.verifyCode("org@fest.test", "123456");
    expect(api.session?.email).toBe("org@fest.test");
    await api.listAttendees();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    // A reload (a new client) starts signed out, and a stored editor session is not read either.
    expect(createApi(backend, { fetch: verifyAndRefresh().fn }).session).toBeNull();
    signedIn();
    expect(createApi(backend, { fetch: verifyAndRefresh().fn }).session).toBeNull();
  });

  it("the editor's persistent store keeps the session in localStorage across clients", async () => {
    const api = createOrganizerApi(backend, { fetch: verifyAndRefresh().fn, now: () => NOW });
    await api.verifyCode("org@fest.test", "123456");
    expect(localStorage.getItem(KEY)).toContain("\"refreshToken\":\"rt\"");
    // A reload (a new client) is still signed in.
    expect(createOrganizerApi(backend, { fetch: verifyAndRefresh().fn }).session?.email).toBe("org@fest.test");
  });

  it("a memory store never writes the tokens to localStorage or sessionStorage, through sign-in, refresh and sign-out", async () => {
    sessionStorage.clear();
    const sessionStore = createMemoryOrganizerSessionStore();
    const api = createOrganizerApi(backend, { fetch: verifyAndRefresh().fn, now: () => NOW, sessionStore });
    await api.verifyCode("org@fest.test", "123456");
    expect(api.session?.accessToken).toBe("at");
    // expires_in 30 s → the next call refreshes first.
    await api.listAttendees();
    expect(api.session?.accessToken).toBe("fresh");
    expect(sessionStore.load(KEY)?.refreshToken).toBe("rt2");
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    await api.signOut();
    expect(sessionStore.load(KEY)).toBeNull();
    expect(localStorage.length).toBe(0);
  });

  it("with a memory store a reload (a new client, a new store) starts signed out, and ignores a stored session", () => {
    signedIn();
    expect(createOrganizerApi(backend, { sessionStore: createMemoryOrganizerSessionStore() }).session).toBeNull();
  });
});

describe("sign-in with an emailed code", () => {
  it("requests a code, then exchanges it for a session that is stored and announced", async () => {
    const { fn, calls } = fetchMock(({ url }) => {
      if (url.endsWith("/auth/v1/otp")) return json({});
      if (url.endsWith("/auth/v1/verify")) return json({ access_token: "at", refresh_token: "rt", expires_in: 3600, user: { email: "org@fest.test" } });
      throw new Error("unexpected " + url);
    });
    const api = createOrganizerApi(backend, { fetch: fn, now: () => NOW });
    const seen: unknown[] = [];
    api.onSession((s) => seen.push(s));
    await api.requestCode("  Org@Fest.test ");
    expect(calls[0]?.url).toBe(URL_ + "/auth/v1/otp");
    expect(calls[0]?.init.headers.apikey).toBe("sb_publishable_anon");
    expect(JSON.parse(calls[0]?.init.body ?? "")).toEqual({ email: "org@fest.test", create_user: true });

    const session = await api.verifyCode("Org@Fest.test", "123 456");
    expect(JSON.parse(calls[1]?.init.body ?? "")).toEqual({ type: "email", email: "org@fest.test", token: "123456" });
    expect(session).toEqual({ accessToken: "at", refreshToken: "rt", expiresAt: Math.floor(NOW / 1000) + 3600, email: "org@fest.test" });
    expect(api.session).toEqual(session);
    expect(loadOrganizerSession(KEY)).toEqual(session);
    expect(seen).toEqual([session]);
  });

  it("rejects a bad address or empty code before calling, and turns a refused code into a clear error", async () => {
    const { fn } = fetchMock(() => json({ error_code: "otp_expired", msg: "Token has expired or is invalid" }, 403));
    const api = createOrganizerApi(backend, { fetch: fn });
    await expect(api.requestCode("nope")).rejects.toMatchObject({ kind: "invalid" });
    await expect(api.verifyCode("org@fest.test", " ")).rejects.toMatchObject({ kind: "invalid" });
    await expect(api.verifyCode("org@fest.test", "000000")).rejects.toMatchObject({ kind: "invalid", message: expect.stringContaining("wrong or has expired") });
    expect(api.session).toBeNull();
  });

  it("signs out locally first, then tells the project (best effort)", async () => {
    signedIn();
    const { fn, calls } = fetchMock(() => {
      throw new TypeError("offline");
    });
    const api = createOrganizerApi(backend, { fetch: fn });
    expect(api.session).not.toBeNull();
    await api.signOut();
    expect(api.session).toBeNull();
    expect(loadOrganizerSession(KEY)).toBeNull();
    // scope=local: only THIS device; the default (global) signs out every phone sharing the email.
    expect(calls[0]?.url).toBe(URL_ + "/auth/v1/logout?scope=local");
    expect(calls[0]?.init.headers.Authorization).toBe("Bearer tok");
  });

  it("forgets every project's organizer session and nothing else (editor logout)", () => {
    saveOrganizerSession({ accessToken: "a", refreshToken: "r", expiresAt: 1, email: "a@x.test" }, organizerSessionKey("https://one.supabase.co"));
    saveOrganizerSession({ accessToken: "b", refreshToken: "r", expiresAt: 1, email: "b@x.test" }, organizerSessionKey("https://two.supabase.co"));
    saveOrganizerSession({ accessToken: "c", refreshToken: "r", expiresAt: 1, email: "c@x.test" });
    localStorage.setItem("sdc-attendee-session:one.supabase.co", "{}");
    localStorage.setItem("chrome-theme", "dark");
    expect(forgetOrganizerSessions().sort()).toEqual([ORGANIZER_SESSION_KEY, organizerSessionKey("https://one.supabase.co"), organizerSessionKey("https://two.supabase.co")].sort());
    expect(localStorage.length).toBe(2);
    expect(localStorage.getItem("chrome-theme")).toBe("dark");
    expect(localStorage.getItem("sdc-attendee-session:one.supabase.co")).toBe("{}");
    expect(forgetOrganizerSessions()).toEqual([]);
  });
});

describe("attendees", () => {
  it("lists every attendee through 1000-row pages with the organizer's token", async () => {
    signedIn();
    const page1 = Array.from({ length: 1000 }, (_, i) => attendee({ id: `p${String(i)}`, name: `N${String(i)}` }));
    const { fn, calls } = fetchMock(({ init }) => (init.headers.Range === "0-999" ? json(page1) : json([attendee({ id: "last" })])));
    const api = createOrganizerApi(backend, { fetch: fn });
    const rows = await api.listAttendees();
    expect(rows).toHaveLength(1001);
    expect(calls[0]?.url).toContain("/rest/v1/attendees?select=");
    expect(calls[0]?.url).toContain("order=name.asc");
    expect(calls[0]?.init.headers.Authorization).toBe("Bearer tok");
    expect(calls[0]?.init.headers.apikey).toBe("sb_publishable_anon");
    expect(calls[1]?.init.headers.Range).toBe("1000-1999");
  });

  it("asks only for the people changed since a time, and the awards after an id", async () => {
    signedIn();
    const { fn, calls } = fetchMock(() => json([attendee()]));
    const api = createOrganizerApi(backend, { fetch: fn });
    expect(await api.listAttendeesChangedSince("2026-11-27T18:00:00+00:00")).toHaveLength(1);
    expect(calls[0]?.url).toContain("updated_at=gte.2026-11-27T18%3A00%3A00%2B00%3A00");
    expect(calls[0]?.url).toContain("order=updated_at.asc,id.asc&limit=1000");
    await api.listPointsAwardsAfter(41);
    expect(calls[1]?.url).toContain("/rest/v1/points_awards?select=id,attendee_id,points,reason,created_at&id=gt.41&order=id.asc");
  });

  it("sends an award's queue id, and drops it on a project before schema 20", async () => {
    signedIn();
    const { fn, calls } = fetchMock(({ init }) =>
      init.body?.includes("p_client_ref") ? json({ code: "PGRST202", message: "Could not find the function" }, 404) : json(12),
    );
    const api = createOrganizerApi(backend, { fetch: fn });
    expect(await api.awardPoints("a1", 5, " Battle ", "c0000000-0000-4000-8000-000000000001")).toBe(12);
    expect(JSON.parse(calls[0]?.init.body ?? "{}")).toEqual({ p_attendee_id: "a1", p_points: 5, p_reason: "Battle", p_client_ref: "c0000000-0000-4000-8000-000000000001" });
    expect(JSON.parse(calls[1]?.init.body ?? "{}")).toEqual({ p_attendee_id: "a1", p_points: 5, p_reason: "Battle" });
    // Without a queue id: one call, no fallback.
    await api.awardPoints("a1", 5);
    expect(calls).toHaveLength(3);
  });

  it("parses live poll tallies, and tolerates a project without the function", async () => {
    signedIn();
    const rows = [
      { poll_id: "name-the-wise-one", option_id: "owly", votes: 12 },
      { poll_id: "name-the-wise-one", option_id: "yuki", votes: 7 },
    ];
    const { fn, calls } = fetchMock(() => json(rows));
    const api = createOrganizerApi(backend, { fetch: fn });
    expect(await api.pollResults()).toEqual([
      { pollId: "name-the-wise-one", optionId: "owly", votes: 12 },
      { pollId: "name-the-wise-one", optionId: "yuki", votes: 7 },
    ]);
    expect(calls[0]?.url).toContain("/rest/v1/rpc/poll_vote_counts");

    const missing = createOrganizerApi(backend, {
      fetch: fetchMock(() => json({ code: "PGRST202", message: "Could not find the function" }, 404)).fn,
    });
    expect(await missing.pollResults()).toEqual([]);
  });

  it("publishes a vote's options with the team that can't pick each one", async () => {
    signedIn();
    const { fn, calls } = fetchMock(() => new Response(null, { status: 204 }));
    const api = createOrganizerApi(backend, { fetch: fn });
    await api.savePollOptions("choreo", [
      { optionId: "mischief", points: 0, label: "Mischief", team: " Spinvokers " },
      { optionId: "open", points: 0, label: "Anyone", team: "  " },
    ]);
    await api.savePollQuestion("choreo", { kind: "vote", points: 0 });
    expect(JSON.parse(calls[0]?.init.body ?? "{}").p_options).toEqual([
      { option_id: "mischief", points: 0, team_points: {}, label: "Mischief", team: "Spinvokers" },
      { option_id: "open", points: 0, team_points: {}, label: "Anyone", team: null },
    ]);
    expect(JSON.parse(calls[1]?.init.body ?? "{}")).toEqual({ p_poll_id: "choreo", p_kind: "vote", p_points: 0, p_explanation: null });
  });

  it("publishes a pool question's kind, free-text points and explanation", async () => {
    signedIn();
    const { fn, calls } = fetchMock(() => new Response(null, { status: 204 }));
    const api = createOrganizerApi(backend, { fetch: fn });
    await api.savePollQuestion("feedback", { kind: "text", points: 1.4, explanation: "  Thanks!  " });
    await api.savePollQuestion("anita-1", { kind: "choice", points: 1, explanation: "   " });
    expect(calls[0]?.url).toContain("/rest/v1/rpc/save_poll_question");
    expect(JSON.parse(calls[0]?.init.body ?? "{}")).toEqual({ p_poll_id: "feedback", p_kind: "text", p_points: 1, p_explanation: "Thanks!" });
    expect(JSON.parse(calls[1]?.init.body ?? "{}")).toEqual({ p_poll_id: "anita-1", p_kind: "choice", p_points: 1, p_explanation: null });
  });

  it("reads the anonymous free-text answers, and tolerates a project without the function", async () => {
    signedIn();
    const { fn, calls } = fetchMock(() => json([{ poll_id: "feedback", answers: ["More zouk", "Great DJ", 7] }, { bad: 1 }]));
    const api = createOrganizerApi(backend, { fetch: fn });
    expect(await api.pollTextAnswers()).toEqual([{ pollId: "feedback", answers: ["More zouk", "Great DJ"] }]);
    expect(calls[0]?.url).toContain("/rest/v1/rpc/pool_text_answer_list");
    const missing = createOrganizerApi(backend, { fetch: fetchMock(() => json({ code: "PGRST202", message: "Could not find the function" }, 404)).fn });
    expect(await missing.pollTextAnswers()).toEqual([]);
  });

  it("publishes a survey's settings and definition", async () => {
    signedIn();
    const { fn, calls } = fetchMock(() => new Response(null, { status: 204 }));
    const api = createOrganizerApi(backend, { fetch: fn });
    await api.saveSurvey("bb26", { title: "  Feedback ", points: 1.6, open: true, definition: { steps: [] } });
    await api.saveSurvey("old", { points: -3, open: false, definition: {} });
    expect(calls[0]?.url).toContain("/rest/v1/rpc/save_survey");
    expect(JSON.parse(calls[0]?.init.body ?? "{}")).toEqual({ p_survey_id: "bb26", p_title: "Feedback", p_points: 2, p_open: true, p_definition: { steps: [] } });
    expect(JSON.parse(calls[1]?.init.body ?? "{}")).toEqual({ p_survey_id: "old", p_title: null, p_points: 0, p_open: false, p_definition: {} });
  });

  it("reads the survey report, and tolerates a project without the function", async () => {
    signedIn();
    const { fn, calls } = fetchMock(() => json([
      {
        survey_id: "bb26", title: "Feedback", points: 1, open: true, definition: { steps: [] }, submissions: 2,
        teams: [{ team: "Eledancers", submissions: 1, points: 1 }, { team: null, submissions: 1, points: 1 }],
        responses: [{ overall: 5 }, [1], { overall: 3 }],
      },
      { bad: 1 },
    ]));
    const api = createOrganizerApi(backend, { fetch: fn });
    expect(await api.surveyReport()).toEqual([{
      surveyId: "bb26", title: "Feedback", points: 1, open: true, definition: { steps: [] }, submissions: 2, counted: 2,
      teams: [{ team: "Eledancers", submissions: 1, points: 1 }, { team: null, submissions: 1, points: 1 }],
      responses: [{ overall: 5 }, { overall: 3 }], responsesTotal: 2, truncated: false,
    }]);
    expect(calls[0]?.url).toContain("/rest/v1/rpc/survey_report");
    const missing = createOrganizerApi(backend, { fetch: fetchMock(() => json({ code: "PGRST202", message: "Could not find the function" }, 404)).fn });
    expect(await missing.surveyReport()).toEqual([]);
  });

  it("reads a bounded survey report (schema 42): the latest answers, the total and truncated", async () => {
    signedIn();
    const { fn } = fetchMock(() => json([{
      survey_id: "bb26", points: 1, open: true, definition: {}, submissions: 4200, counted: 10, teams: [],
      responses_total: 4200, truncated: true, responses: [{ overall: 5 }],
    }]));
    const [report] = await createOrganizerApi(backend, { fetch: fn }).surveyReport();
    expect(report).toMatchObject({ responsesTotal: 4200, truncated: true, responses: [{ overall: 5 }] });
  });

  it("publishes a pool's trusted option weights and team bonuses, clamping and dropping empties", async () => {
    signedIn();
    const { fn, calls } = fetchMock(() => new Response(null, { status: 204 }));
    const api = createOrganizerApi(backend, { fetch: fn });
    await api.savePollOptions("name-the-mascot", [
      { optionId: "y2020", points: 1, teamPoints: { Eledancers: 2000, "": 9 }, label: "2020" }, // clamp 2000→1000, drop empty team
      { optionId: "y2019", points: 0, label: "2019" },
      { optionId: "", points: 9, label: "Dropped" }, // no stored id → dropped
    ]);
    expect(calls[0]?.url).toContain("/rest/v1/rpc/save_poll_options");
    expect(JSON.parse(calls[0]?.init.body ?? "{}")).toEqual({
      p_poll_id: "name-the-mascot",
      p_options: [
        { option_id: "y2020", points: 1, team_points: { Eledancers: 1000 }, label: "2020", team: null },
        { option_id: "y2019", points: 0, team_points: {}, label: "2019", team: null },
      ],
    });
  });

  it("refreshes an expiring token once before a call, and signs out when the refresh is refused", async () => {
    signedIn(Math.floor(NOW / 1000) + 30);
    const { fn, calls } = fetchMock(({ url }) => {
      if (url.includes("grant_type=refresh_token")) return json({ access_token: "fresh", refresh_token: "ref2", expires_at: Math.floor(NOW / 1000) + 3600 });
      return json([]);
    });
    const api = createOrganizerApi(backend, { fetch: fn, now: () => NOW });
    await api.listAttendees();
    expect(JSON.parse(calls[0]?.init.body ?? "")).toEqual({ refresh_token: "ref" });
    expect(calls[1]?.init.headers.Authorization).toBe("Bearer fresh");
    expect(api.session?.refreshToken).toBe("ref2");

    signedIn(Math.floor(NOW / 1000) - 10);
    const refused = createOrganizerApi(backend, { fetch: fetchMock(() => json({ error: "invalid_grant" }, 400)).fn, now: () => NOW });
    await expect(refused.listAttendees()).rejects.toMatchObject({ kind: "auth" });
    expect(refused.session).toBeNull();
  });

  it.each([
    ["429 (rate limit)", () => json({ msg: "Too many requests" }, 429), { kind: "server", status: 429 }],
    ["503 (gateway)", () => new Response("<html>Service Unavailable</html>", { status: 503 }), { kind: "server", status: 503 }],
    ["500", () => json({ msg: "boom" }, 500), { kind: "server", status: 500 }],
    ["400 without an invalid-grant error", () => json({ error_code: "validation_failed", msg: "x" }, 400), { kind: "server", status: 400 }],
    ["network error", () => { throw new TypeError("Failed to fetch"); }, { kind: "network" }],
  ])("keeps the session when the refresh fails transiently: %s", async (_name, answer, expected) => {
    signedIn(Math.floor(NOW / 1000) - 10);
    const { fn, calls } = fetchMock(answer);
    const api = createOrganizerApi(backend, { fetch: fn, now: () => NOW });
    await expect(api.listAttendees()).rejects.toMatchObject(expected);
    expect(calls).toHaveLength(1);
    expect(api.session?.refreshToken).toBe("ref");
    expect(loadOrganizerSession(KEY)?.refreshToken).toBe("ref");
  });

  it.each([
    ["400 invalid_grant", json({ error: "invalid_grant", error_description: "Invalid Refresh Token: Refresh Token Not Found" }, 400)],
    ["400 refresh_token_not_found", json({ code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token: Refresh Token Not Found" }, 400)],
    ["401 session_not_found", json({ error_code: "session_not_found", msg: "Session not found" }, 401)],
  ])("signs out only when the refresh token is revoked: %s", async (_name, answer) => {
    signedIn(Math.floor(NOW / 1000) - 10);
    const api = createOrganizerApi(backend, { fetch: fetchMock(() => answer.clone()).fn, now: () => NOW });
    await expect(api.listAttendees()).rejects.toMatchObject({ kind: "auth" });
    expect(api.session).toBeNull();
    expect(loadOrganizerSession(KEY)).toBeNull();
  });

  it("shares one refresh between concurrent calls (single-flight)", async () => {
    signedIn(Math.floor(NOW / 1000) - 10);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const { fn, calls } = fetchMock(async ({ url }) => {
      if (url.includes("grant_type=refresh_token")) {
        await gate;
        return json({ access_token: "fresh", refresh_token: "ref2", expires_at: Math.floor(NOW / 1000) + 3600 });
      }
      return json([]);
    });
    const api = createOrganizerApi(backend, { fetch: fn, now: () => NOW });
    const both = Promise.all([api.listAttendees(), api.listCodes(), api.accessToken()]);
    release();
    const [, , token] = await both;
    expect(token).toBe("fresh");
    expect(calls.filter((c) => c.url.includes("grant_type=refresh_token"))).toHaveLength(1);
    expect(calls.filter((c) => c.url.includes("/rest/v1/")).every((c) => c.init.headers.Authorization === "Bearer fresh")).toBe(true);
  });

  it("on a REST 401 ('JWT expired') refreshes once and retries without signing out", async () => {
    signedIn();
    const { fn, calls } = fetchMock(({ url, init }) => {
      if (url.includes("grant_type=refresh_token")) return json({ access_token: "fresh", refresh_token: "ref2", expires_at: Math.floor(Date.now() / 1000) + 3600 });
      return init.headers.Authorization === "Bearer fresh" ? json([attendee()]) : json({ code: "PGRST301", message: "JWT expired" }, 401);
    });
    const api = createOrganizerApi(backend, { fetch: fn });
    await expect(api.listAttendees()).resolves.toHaveLength(1);
    expect(calls.map((c) => c.url.includes("grant_type=refresh_token") ? "refresh" : "rest")).toEqual(["rest", "refresh", "rest"]);
    expect(api.session).toMatchObject({ accessToken: "fresh", refreshToken: "ref2" });
    expect(loadOrganizerSession(KEY)?.refreshToken).toBe("ref2");
  });

  it("keeps the organizer signed in when the refresh after a 401 hits a hiccup", async () => {
    signedIn();
    const { fn } = fetchMock(({ url }) => (url.includes("grant_type=refresh_token") ? json({ message: "upstream" }, 503) : json({ message: "JWT expired" }, 401)));
    const api = createOrganizerApi(backend, { fetch: fn });
    await expect(api.listAttendees()).rejects.toMatchObject({ kind: "server", status: 503 });
    expect(api.session?.refreshToken).toBe("ref");
    expect(loadOrganizerSession(KEY)?.refreshToken).toBe("ref");
  });

  it("signs out when the refresh after a 401 is revoked, or when the renewed token is still refused", async () => {
    signedIn();
    const revoked = createOrganizerApi(backend, { fetch: fetchMock(({ url }) => (url.includes("grant_type=refresh_token") ? json({ error: "invalid_grant" }, 400) : json({ message: "JWT expired" }, 401))).fn });
    await expect(revoked.listAttendees()).rejects.toMatchObject({ kind: "auth" });
    expect(revoked.session).toBeNull();

    signedIn();
    const { fn, calls } = fetchMock(({ url }) => (url.includes("grant_type=refresh_token") ? json({ access_token: "fresh", refresh_token: "ref2", expires_at: Math.floor(Date.now() / 1000) + 3600 }) : json({ message: "JWT expired" }, 401)));
    const refused = createOrganizerApi(backend, { fetch: fn });
    await expect(refused.listAttendees()).rejects.toMatchObject({ kind: "auth" });
    expect(refused.session).toBeNull();
    expect(calls).toHaveLength(3);
  });

  it("maps PostgREST errors by kind", async () => {
    const { fn } = fetchMock(() => json({ message: "JWT expired" }, 401));
    signedIn();
    const forbidden = createOrganizerApi(backend, { fetch: fetchMock(() => json({ code: "42501", message: "new row violates row-level security policy" }, 403)).fn });
    await expect(forbidden.createAttendee({ name: "x" })).rejects.toMatchObject({ kind: "forbidden" });
    signedIn();
    const invalid = createOrganizerApi(backend, { fetch: fetchMock(() => json({ code: "23514", message: "check constraint" }, 400)).fn });
    await expect(invalid.createAttendee({ name: "" })).rejects.toMatchObject({ kind: "invalid", code: "23514" });
    signedIn();
    const offline = createOrganizerApi(backend, { fetch: fetchMock(() => { throw new TypeError("Failed to fetch"); }).fn });
    await expect(offline.listAttendees()).rejects.toMatchObject({ kind: "network" });
    localStorage.clear();
    await expect(createOrganizerApi(backend, { fetch: fn }).listAttendees()).rejects.toMatchObject({ kind: "auth" });
  });

  it("creates and updates attendees with cleaned input and returns the saved row", async () => {
    signedIn();
    const { fn, calls } = fetchMock(({ init }) => json([attendee({ ...(JSON.parse(init.body ?? "{}") as object) })]));
    const api = createOrganizerApi(backend, { fetch: fn });
    const created = await api.createAttendee({ name: "  Ana  ", email: " Ana@X.test ", ticket_id: "", instagram: "@ana" });
    expect(calls[0]?.init.method).toBe("POST");
    expect(calls[0]?.init.headers.Prefer).toBe("return=representation");
    expect(JSON.parse(calls[0]?.init.body ?? "")).toEqual({ name: "Ana", email: "ana@x.test", ticket_id: null, instagram: "ana" });
    expect(created.name).toBe("Ana");

    // profile_public is the attendee's choice: an organizer write never carries it.
    await api.updateAttendee("a1", { notes: "VIP", profile_public: true } as unknown as Parameters<typeof api.updateAttendee>[1]);
    expect(calls[1]?.init.method).toBe("PATCH");
    expect(calls[1]?.url).toContain("/rest/v1/attendees?id=eq.a1&select=");
    expect(JSON.parse(calls[1]?.init.body ?? "")).toEqual({ notes: "VIP" });

    const gone = createOrganizerApi(backend, { fetch: fetchMock(() => json([])).fn });
    await expect(gone.updateAttendee("zzz", { name: "x" })).rejects.toMatchObject({ kind: "forbidden" });
  });

  it("attaches a wristband, and names the current wearer on a duplicate", async () => {
    signedIn();
    const { fn, calls } = fetchMock(({ url, init }) => {
      if (init.method === "PATCH") return json([attendee({ wristband_id: ID, wristband_attached_at: "2026-10-30T10:00:00Z" })]);
      if (url.includes(`wristband_id=eq.${ID}`)) return json([attendee({ id: "other", name: "Bea" })]);
      throw new Error("unexpected " + url);
    });
    const api = createOrganizerApi(backend, { fetch: fn });
    const attached = await api.attachWristband("a1", ID);
    expect(attached.wristband_id).toBe(ID);
    expect(JSON.parse(calls[0]?.init.body ?? "")).toEqual({ wristband_id: ID });
    await expect(api.attachWristband("a1", "not-an-id")).rejects.toMatchObject({ kind: "invalid" });

    const dup = createOrganizerApi(backend, {
      fetch: fetchMock(({ url, init }) => {
        if (init.method === "PATCH") return json({ code: "23505", message: "duplicate key value violates unique constraint" }, 409);
        if (url.includes("wristband_id=eq.")) return json([attendee({ id: "other", name: "Bea" })]);
        throw new Error("unexpected " + url);
      }).fn,
    });
    await expect(dup.attachWristband("a1", ID)).rejects.toMatchObject({ kind: "conflict", message: "This wristband is already attached to Bea." });

    expect(await api.findByWristband(ID)).toMatchObject({ name: "Bea" });
    const detached = await api.detachWristband("a1");
    expect(JSON.parse(calls[calls.length - 1]?.init.body ?? "")).toEqual({ wristband_id: null });
    expect(detached).toBeTruthy();
    expect(new OrganizerApiError("server", 500, "x")).toBeInstanceOf(Error);
  });
});

describe("wristband codes", () => {
  const code = (id: string, batch = "Batch 1") => ({ id, batch, base_url: "https://social.fest.test", created_at: "2026-10-31T00:00:00Z" });

  it("generates exactly the requested count, regenerating codes that already exist", async () => {
    signedIn();
    const ids = ["AAAAAAAA", "BBBBBBBB", "CCCCCCCC", "DDDDDDDD"];
    let next = 0;
    const { fn, calls } = fetchMock(({ init }) => {
      const sent = JSON.parse(init.body ?? "[]") as Array<{ id: string; batch: string; base_url: string }>;
      // "BBBBBBBB" already exists in the project: ignore-duplicates drops it from the answer.
      return json(sent.filter((r) => r.id !== "BBBBBBBB").map((r) => code(r.id, r.batch)));
    });
    const api = createOrganizerApi(backend, { fetch: fn, newCode: () => ids[next++] ?? "ZZZZZZZZ" });
    const created = await api.createCodes(" Batch 1 ", "https://social.fest.test", 3);
    expect(created.map((c) => c.id)).toEqual(["AAAAAAAA", "CCCCCCCC", "DDDDDDDD"]);
    expect(calls).toHaveLength(2);
    expect(calls[0]?.url).toContain("/rest/v1/wristband_codes?on_conflict=id&select=");
    expect(calls[0]?.init.headers.Prefer).toBe("return=representation,resolution=ignore-duplicates");
    expect(JSON.parse(calls[0]?.init.body ?? "")).toEqual([
      { id: "AAAAAAAA", batch: "Batch 1", base_url: "https://social.fest.test" },
      { id: "BBBBBBBB", batch: "Batch 1", base_url: "https://social.fest.test" },
      { id: "CCCCCCCC", batch: "Batch 1", base_url: "https://social.fest.test" },
    ]);
    expect(JSON.parse(calls[1]?.init.body ?? "")).toEqual([{ id: "DDDDDDDD", batch: "Batch 1", base_url: "https://social.fest.test" }]);
  });

  it("sends large batches in chunks of 500 and never repeats a code within a batch", async () => {
    signedIn();
    const { fn, calls } = fetchMock(({ init }) => json((JSON.parse(init.body ?? "[]") as Array<{ id: string }>).map((r) => code(r.id))));
    const api = createOrganizerApi(backend, { fetch: fn });
    const created = await api.createCodes("Big", "https://social.fest.test", 1200);
    expect(created).toHaveLength(1200);
    expect(new Set(created.map((c) => c.id)).size).toBe(1200);
    expect(calls.map((c) => (JSON.parse(c.init.body ?? "[]") as unknown[]).length)).toEqual([500, 500, 200]);
  });

  it("validates the batch name, count and address before calling", async () => {
    signedIn();
    const { fn, calls } = fetchMock(() => json([]));
    const api = createOrganizerApi(backend, { fetch: fn });
    await expect(api.createCodes(" ", "https://social.fest.test", 10)).rejects.toMatchObject({ kind: "invalid" });
    await expect(api.createCodes("B", "https://social.fest.test", 0)).rejects.toMatchObject({ kind: "invalid" });
    await expect(api.createCodes("B", "https://social.fest.test", 5001)).rejects.toMatchObject({ kind: "invalid" });
    await expect(api.createCodes("B", "http://social.fest.test", 10)).rejects.toMatchObject({ kind: "invalid" });
    await expect(api.createCodes("B", "https://social.fest.test/x", 10)).rejects.toMatchObject({ kind: "invalid" });
    expect(calls).toHaveLength(0);
  });

  it("gives up instead of looping forever when nothing new can be stored", async () => {
    signedIn();
    const api = createOrganizerApi(backend, { fetch: fetchMock(() => json([])).fn });
    await expect(api.createCodes("B", "https://social.fest.test", 2)).rejects.toMatchObject({ kind: "server" });
  });

  it("lists codes oldest first and deletes a whole batch", async () => {
    signedIn();
    const { fn, calls } = fetchMock(({ init }) => (init.method === "DELETE" ? new Response(null, { status: 204 }) : json([code("AAAAAAAA")])));
    const api = createOrganizerApi(backend, { fetch: fn });
    expect(await api.listCodes()).toEqual([code("AAAAAAAA")]);
    expect(calls[0]?.url).toContain("/rest/v1/wristband_codes?select=id,batch,base_url,created_at,pass_kind&order=created_at.asc,id.asc");
    await api.deleteBatch("Main, VIP");
    expect(calls[1]?.init.method).toBe("DELETE");
    expect(calls[1]?.url).toBe(`${URL_}/rest/v1/wristband_codes?batch=eq.Main%2C%20VIP`);
  });
});

describe("announcements (Notifications tab)", () => {
  it("lists, creates, deletes announcements and reads push stats with the organizer token", async () => {
    signedIn();
    const row = { id: "n1", title: "Doors open", body: "Now", url: null, publish_at: "2026-11-27T17:00:00Z", created_at: "2026-11-27T16:00:00Z", sent_at: null, announcement_deliveries: [] };
    const { fn, calls } = fetchMock(({ url, init }) => {
      if (url.includes("/rest/v1/rpc/organizer_push_stats")) return json([{ subscribers: 12, stale: 1 }]);
      if (url.includes("/rest/v1/announcements")) {
        if (init.method === "POST") return json([{ ...row, title: (JSON.parse(init.body ?? "{}") as { title: string }).title }]);
        if (init.method === "DELETE") return json([{ id: "n1" }]);
        return json([row]);
      }
      return json({}, 404);
    });
    const api = createOrganizerApi(backend, { fetch: fn });
    // A row without a type reads as info.
    await expect(api.listAnnouncements()).resolves.toEqual([{ ...row, kind: "info" }]);
    expect(calls[0]?.url).toContain("select=id,title,body,url,publish_at,kind,team,team_color,team_only,created_at");
    expect(calls[0]?.url).toContain("announcement_deliveries(sent,failed,finished_at)");
    expect(calls[0]?.init.headers.Authorization).toBe("Bearer tok");

    const created = await api.createAnnouncement({ title: "  Secret afterparty ", body: " Room 2 ", url: "", publish_at: "2026-11-28T01:00:00Z" });
    expect(created.title).toBe("Secret afterparty");
    expect(JSON.parse(calls[1]?.init.body ?? "{}")).toEqual({ title: "Secret afterparty", body: "Room 2", url: null, publish_at: "2026-11-28T01:00:00Z" });
    await expect(api.createAnnouncement({ title: "  " })).rejects.toMatchObject({ kind: "invalid" });

    // A house announcement (schema 25): the house, its colour (only a safe one), the names it goes by, "only this house".
    await api.createAnnouncement({ title: "Meet at the bar", kind: "team", team: { name: " Casa Fuego ", color: "url(x)", keys: ["fuego", "casa fuego"], only: true } });
    expect(JSON.parse(calls.at(-1)?.init.body ?? "{}")).toEqual({
      title: "Meet at the bar", body: null, url: null, kind: "team", team: "Casa Fuego", team_color: null, team_keys: ["fuego", "casa fuego"], team_only: true,
    });
    expect(calls.at(-1)?.url).toContain("select=id,title,body,url,publish_at,kind,team,team_color,team_only,created_at");
    // No names to match: never "only this house" (nobody would get it).
    await api.createAnnouncement({ title: "Lead", kind: "team", team: { name: "Fuego", color: "#E5484D", keys: [], only: true } });
    expect(JSON.parse(calls.at(-1)?.init.body ?? "{}")).toMatchObject({ team_color: "#E5484D", team_keys: [], team_only: false });
    await expect(api.createAnnouncement({ title: "No house", kind: "team" })).rejects.toMatchObject({ kind: "invalid", reason: "team_required" });

    const before = calls.length;
    await api.deleteAnnouncement("n1");
    expect(calls).toHaveLength(before + 1);
    expect(calls.at(-1)?.url).toContain("/announcements?id=eq.n1&select=id");
    expect(calls.at(-1)?.init.method).toBe("DELETE");
    expect(calls.at(-1)?.init.headers.Prefer).toBe("return=representation");

    await expect(api.pushStats()).resolves.toEqual({ subscribers: 12, stale: 1 });
    await expect(api.accessToken()).resolves.toBe("tok");
  });

  it("reports a delete RLS filtered to zero rows as forbidden, never as done", async () => {
    signedIn();
    // A non-organizer session: it can read published announcements, but its DELETE is
    // filtered by RLS to zero rows and PostgREST still answers success.
    const { fn, calls } = fetchMock(({ init }) => (init.method === "DELETE" ? json([]) : json([{ id: "n1" }])));
    const api = createOrganizerApi(backend, { fetch: fn });
    await expect(api.deleteAnnouncement("n1")).rejects.toMatchObject({ kind: "forbidden", reason: "not_organizer" });
    expect(calls.map((c) => c.init.method ?? "GET")).toEqual(["DELETE", "GET"]);
  });

  it("treats a zero-row delete of an announcement that is already gone as done", async () => {
    signedIn();
    const { fn } = fetchMock(() => json([]));
    const api = createOrganizerApi(backend, { fetch: fn });
    await expect(api.deleteAnnouncement("n1")).resolves.toBeUndefined();
  });

  it("edits a scheduled announcement: PATCH only the unsent row, always writing kind and clearing a dropped house", async () => {
    signedIn();
    const row = { id: "n1", title: "Afterparty", body: null, url: null, publish_at: "2026-11-28T01:00:00Z", created_at: "2026-11-27T16:00:00Z", sent_at: null, announcement_deliveries: [], kind: "schedule", team: null, team_color: null, team_only: false };
    const { fn, calls } = fetchMock(({ init }) => json([{ ...row, ...(JSON.parse(init.body ?? "{}") as object) }]));
    const api = createOrganizerApi(backend, { fetch: fn });
    const updated = await api.updateAnnouncement("n1", { title: " Afterparty moved ", body: " Tent B ", url: "", kind: "schedule", publish_at: "2026-11-28T02:00:00Z" });
    expect(updated.kind).toBe("schedule");
    expect(calls.at(-1)?.init.method).toBe("PATCH");
    // Only an unsent row may be edited (the dispatcher must not have claimed it).
    expect(calls.at(-1)?.url).toContain("/announcements?id=eq.n1&sent_at=is.null");
    expect(JSON.parse(calls.at(-1)?.init.body ?? "{}")).toEqual({
      title: "Afterparty moved", body: "Tent B", url: null, kind: "schedule", publish_at: "2026-11-28T02:00:00Z",
      team: null, team_color: null, team_keys: [], team_only: false,
    });
  });

  it("treats a zero-row announcement edit (already sent, or not an organizer) as a clear error", async () => {
    signedIn();
    const { fn } = fetchMock(() => json([]));
    const api = createOrganizerApi(backend, { fetch: fn });
    await expect(api.updateAnnouncement("n1", { title: "Too late", kind: "info" })).rejects.toMatchObject({ reason: "announcement_sent" });
  });

  /** PostgREST's answer for an RPC a schema-12 project does not have. */
  const noFunction = () => json({ code: "PGRST202", message: "Could not find the function public.publish_live_scores(points) in the schema cache" }, 404);
  const teams = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`team-${String(i)}`, i]));

  it("publishes live scores in ONE call to publish_live_scores (schema 13)", async () => {
    signedIn();
    const { fn, calls } = fetchMock(() => json("2026-11-05T20:00:00.5+00:00"));
    const api = createOrganizerApi(backend, { fetch: fn });
    await expect(api.publishLiveScores({ red: 12, 'b"l\\ue': 7.5, [`x${"y".repeat(79)}`]: -1e9 })).resolves.toEqual({ updatedAt: "2026-11-05T20:00:00.5+00:00" });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`${URL_}/rest/v1/rpc/publish_live_scores`);
    expect(calls[0]?.init.method).toBe("POST");
    expect(calls[0]?.init.headers.Authorization).toBe("Bearer tok");
    // Every entry as given (the bounds are inclusive); the time is never sent (the project's clock stamps it).
    expect(JSON.parse(calls[0]?.init.body ?? "{}")).toEqual({ points: { red: 12, 'b"l\\ue': 7.5, [`x${"y".repeat(79)}`]: -1e9 } });
  });

  it("refuses (never silently drops) an entry outside the bounds, before writing anything: dropping it would delete that team from the scoreboard", async () => {
    signedIn();
    const { fn, calls } = fetchMock(() => json("2026-11-05T20:00:00Z"));
    const api = createOrganizerApi(backend, { fetch: fn });
    for (const [team, points] of [["", 3], [`x${"y".repeat(80)}`, 1], ["nan", Number.NaN], ["inf", Number.POSITIVE_INFINITY], ["huge", 1e12], ["low", -1e9 - 1]] as const) {
      await expect(api.publishLiveScores({ red: 12, [team]: points })).rejects.toMatchObject({ kind: "invalid", reason: "score_out_of_bounds", params: { team, max: String(LIVE_SCORE_POINTS_MAX) } });
    }
    expect(calls).toHaveLength(0);
  });

  it("refuses more than 200 teams before writing anything, like the media-CDN route", async () => {
    signedIn();
    const { fn, calls } = fetchMock(() => json("2026-11-05T20:00:00Z"));
    const api = createOrganizerApi(backend, { fetch: fn });
    await expect(api.publishLiveScores(teams(LIVE_SCORE_TEAMS_MAX + 1))).rejects.toMatchObject({ kind: "invalid", reason: "too_many_teams", message: "Too many teams" });
    expect(calls).toHaveLength(0);
    // Exactly the maximum is fine.
    await expect(api.publishLiveScores(teams(LIVE_SCORE_TEAMS_MAX))).resolves.toEqual({ updatedAt: "2026-11-05T20:00:00Z" });
    expect(Object.keys((JSON.parse(calls[0]?.init.body ?? "{}") as { points: object }).points)).toHaveLength(LIVE_SCORE_TEAMS_MAX);
  });

  it("passes a refused or unconfirmed call through, without the older requests", async () => {
    signedIn();
    const refused = fetchMock(() => json({ code: "42501", message: "This email is not an organizer of this app." }, 403));
    await expect(createOrganizerApi(backend, { fetch: refused.fn }).publishLiveScores({ red: 1 })).rejects.toMatchObject({ kind: "forbidden" });
    expect(refused.calls).toHaveLength(1);
    const unconfirmed = fetchMock(() => json(null));
    await expect(createOrganizerApi(backend, { fetch: unconfirmed.fn }).publishLiveScores({ red: 1 })).rejects.toMatchObject({ kind: "server" });
    expect(unconfirmed.calls).toHaveLength(1);
  });

  it("on a schema-12 project (no function), falls back to: upsert the points, drop the teams that left, let the project stamp the time", async () => {
    signedIn();
    const { fn, calls } = fetchMock(({ url }) => (url.includes("/rpc/") ? noFunction() : url.includes("/live_scores_meta?select=") ? json([{ updated_at: "2026-11-05T20:00:00.5+00:00" }], 201) : new Response(null, { status: 204 })));
    const api = createOrganizerApi(backend, { fetch: fn });
    await expect(api.publishLiveScores({ red: 12, 'b"l\\ue': 7.5 })).resolves.toEqual({ updatedAt: "2026-11-05T20:00:00.5+00:00" });
    expect(calls[0]?.url).toBe(`${URL_}/rest/v1/rpc/publish_live_scores`);
    const older = calls.slice(1);
    expect(older.map((c) => c.init.method)).toEqual(["POST", "DELETE", "DELETE", "POST"]);
    // Merged on the team_id primary key.
    expect(JSON.parse(older[0]?.init.body ?? "[]")).toEqual([{ team_id: "red", points: 12 }, { team_id: 'b"l\\ue', points: 7.5 }]);
    expect(older[0]?.init.headers.Prefer).toBe("resolution=merge-duplicates,return=minimal");
    expect(decodeURIComponent(older[1]?.url ?? "")).toBe(`${URL_}/rest/v1/live_scores?team_id=not.in.("red","b\\"l\\\\ue")`);
    expect(older[2]?.url).toBe(`${URL_}/rest/v1/live_scores_meta?id=eq.1`);
    // The time is not sent: the column default (the project's clock) stamps it.
    expect(JSON.parse(older[3]?.init.body ?? "{}")).toEqual({ id: 1 });
    expect(calls.every((c) => c.init.headers.Authorization === "Bearer tok")).toBe(true);
  });

  it("the fallback also refuses more than 200 teams first, clears every team for an empty scoreboard, and fails an unconfirmed publish", async () => {
    signedIn();
    const { fn, calls } = fetchMock(({ url }) => (url.includes("/rpc/") ? new Response("{}", { status: 404 }) : new Response(null, { status: 204 })));
    const api = createOrganizerApi(backend, { fetch: fn });
    await expect(api.publishLiveScores(teams(LIVE_SCORE_TEAMS_MAX + 1))).rejects.toMatchObject({ reason: "too_many_teams" });
    expect(calls).toHaveLength(0);
    await expect(api.publishLiveScores({})).rejects.toMatchObject({ kind: "server" });
    expect(JSON.parse(calls[0]?.init.body ?? "{}")).toEqual({ points: {} });
    expect(calls[1]?.url).toBe(`${URL_}/rest/v1/live_scores?team_id=not.is.null`);
    expect(calls[1]?.init.method).toBe("DELETE");
  });

  it("sends the type only when it is not info (schema 10)", async () => {
    signedIn();
    const { fn, calls } = fetchMock(({ init }) => json([{ id: "n9", title: "x", body: null, url: null, publish_at: "2026-11-27T17:00:00Z", created_at: "2026-11-27T16:00:00Z", sent_at: null, announcement_deliveries: [], kind: (JSON.parse(init.body ?? "{}") as { kind?: string }).kind ?? "info" }]));
    const api = createOrganizerApi(backend, { fetch: fn });
    await expect(api.createAnnouncement({ title: "Room 3 closed", kind: "urgent" })).resolves.toMatchObject({ kind: "urgent" });
    expect(JSON.parse(calls[0]?.init.body ?? "{}")).toMatchObject({ kind: "urgent" });
    await api.createAnnouncement({ title: "Doors", kind: "info" });
    expect(JSON.parse(calls[1]?.init.body ?? "{}")).not.toHaveProperty("kind");
    await api.createAnnouncement({ title: "Doors" });
    expect(JSON.parse(calls[2]?.init.body ?? "{}")).not.toHaveProperty("kind");
  });

  it("reads the delivery counts PostgREST embeds as ONE object (primary key = foreign key), not a list", async () => {
    signedIn();
    const base = { title: "Doors open", body: null, url: null, publish_at: "2026-11-27T17:00:00Z", created_at: "2026-11-27T16:00:00Z", kind: "info" };
    const delivered = { sent: 118, failed: 2, finished_at: "2026-11-27T17:00:20Z" };
    const { fn } = fetchMock(() => json([
      { ...base, id: "sent", sent_at: "2026-11-27T17:00:10Z", announcement_deliveries: delivered },
      { ...base, id: "sending", sent_at: "2026-11-27T17:00:10Z", announcement_deliveries: null },
      { ...base, id: "list", sent_at: "2026-11-27T17:00:10Z", announcement_deliveries: [delivered] },
    ]));
    const api = createOrganizerApi(backend, { fetch: fn });
    const list = await api.listAnnouncements();
    expect(list.map((a) => a.announcement_deliveries)).toEqual([[delivered], null, [delivered]]);
  });

  it("keeps working on a festival project still at schema 9: lists and saves untyped, refuses a typed one clearly", async () => {
    signedIn();
    const row = { id: "n1", title: "Doors open", body: null, url: null, publish_at: "2026-11-27T17:00:00Z", created_at: "2026-11-27T16:00:00Z", sent_at: null, announcement_deliveries: [] };
    const { fn, calls } = fetchMock(({ url, init }) => {
      if (url.includes(",kind")) return json({ code: "42703", message: "column announcements.kind does not exist" }, 400);
      if (init.method === "POST" && "kind" in (JSON.parse(init.body ?? "{}") as object)) return json({ code: "PGRST204", message: "Could not find the 'kind' column" }, 400);
      return json([row]);
    });
    const api = createOrganizerApi(backend, { fetch: fn });
    await expect(api.listAnnouncements()).resolves.toEqual([{ ...row, kind: "info" }]);
    expect(calls.map((c) => c.url.includes(",kind"))).toEqual([true, true, false]);
    await expect(api.createAnnouncement({ title: "Doors open" })).resolves.toMatchObject({ id: "n1", kind: "info" });
    await expect(api.createAnnouncement({ title: "Room 3 closed", kind: "urgent" })).rejects.toMatchObject({ reason: "kind_unsupported", kind: "invalid" });
  });

  it("refuses a house announcement clearly on a project before schema 25, and still saves typed ones there", async () => {
    signedIn();
    const row = { id: "n1", title: "Doors open", body: null, url: null, publish_at: "2026-11-27T17:00:00Z", created_at: "2026-11-27T16:00:00Z", sent_at: null, announcement_deliveries: [], kind: "urgent" };
    const { fn, calls } = fetchMock(({ url, init }) => {
      if (url.includes(",team")) return json({ code: "42703", message: "column announcements.team does not exist" }, 400);
      if (init.method === "POST" && "team" in (JSON.parse(init.body ?? "{}") as object)) return json({ code: "PGRST204" }, 400);
      return json([row]);
    });
    const api = createOrganizerApi(backend, { fetch: fn });
    await expect(api.listAnnouncements()).resolves.toEqual([row]);
    await expect(api.createAnnouncement({ title: "Room 3 closed", kind: "urgent" })).resolves.toMatchObject({ kind: "urgent" });
    const before = calls.length;
    await expect(api.createAnnouncement({ title: "Meet", kind: "team", team: { name: "Fuego", keys: ["fuego"], only: true } })).rejects.toMatchObject({ reason: "kind_unsupported" });
    // Refused at once: never retried with fewer columns (which would drop the house).
    expect(calls).toHaveLength(before + 1);
  });
});

describe("schema 14: tickets, blocks, import and wristband assignment", () => {
  it("reads the identity columns, and falls back to the schema-13 columns on an older project (once)", async () => {
    signedIn();
    const { fn, calls } = fetchMock((call) => {
      if (call.url.includes("ref,kind")) return json({ code: "42703", message: "column attendees.ref does not exist" }, 400);
      return json([attendee()]);
    });
    const api = createOrganizerApi(backend, { fetch: fn });
    expect(await api.listAttendees()).toEqual([attendee()]);
    await api.updateAttendee("a1", { name: "Ana" });
    // Schema 26's columns (link_image_url) then 18's, 15's and 14's (all refused here), then 13's, which the next call keeps.
    expect(calls.map((c) => (c.url.includes(",link_image_url") ? 26 : c.url.includes(",assigned_email") ? 18 : c.url.includes(",team,dance_role") ? 15 : c.url.includes(",ref,kind") ? 14 : 13))).toEqual([26, 18, 15, 14, 13, 13]);
  });

  it("lists tickets and blocks, and reads an older project's missing tables as none", async () => {
    signedIn();
    const ticket = { id: "t1", attendee_id: "a1", source: "tickettailor", external_id: "TT-1", status: "valid" };
    const { fn, calls } = fetchMock((call) =>
      call.url.includes("/tickets?") ? json([ticket]) : json({ code: "PGRST205", message: "Could not find the table 'public.wristband_blocks'" }, 404),
    );
    const api = createOrganizerApi(backend, { fetch: fn });
    expect(await api.listTickets()).toEqual([ticket]);
    expect(await api.listBlocks()).toEqual([]);
    expect(calls[0]?.init.headers.Range).toBe("0-999");
    expect(await api.listTicketsChangedSince("2026-11-27T18:00:00Z")).toEqual([ticket]);
    expect(calls.at(-1)?.url).toContain("updated_at=gte.2026-11-27T18%3A00%3A00Z&order=updated_at.asc,id.asc");
    expect(calls.at(-1)?.url).toContain(",updated_at,pass_kind");
  });

  it("imports through import_tickets() and checks the source and the size first", async () => {
    signedIn();
    const report = { rows: 1, tickets_new: 1, dry_run: true };
    const { fn, calls } = fetchMock(() => json(report));
    const api = createOrganizerApi(backend, { fetch: fn });
    expect(await api.importTickets("tickettailor", [{ external_id: "TT-1" }], { fileName: "a.csv", complete: true, dryRun: true })).toEqual(report);
    expect(calls[0]?.url).toBe(`${URL_}/rest/v1/rpc/import_tickets`);
    expect(JSON.parse(calls[0]?.init.body ?? "{}")).toEqual({ p_source: "tickettailor", p_rows: [{ external_id: "TT-1" }], p_file_name: "a.csv", p_complete: true, p_dry_run: true });
    await expect(api.importTickets("Ticket Tailor", [])).rejects.toMatchObject({ reason: "bad_source" });
    await expect(api.importTickets("tt", Array.from({ length: 5001 }, (_, i) => ({ external_id: String(i) })))).rejects.toMatchObject({ reason: "too_many_rows" });
    expect(calls).toHaveLength(1);
  });

  it("assigns through assign_wristband() and turns its slugs into reasons the screens translate", async () => {
    signedIn();
    let answer = json({ ...attendee(), wristband_id: ID, checked_in_at: "2026-11-27T18:00:00Z" });
    const { fn, calls } = fetchMock(() => answer);
    const api = createOrganizerApi(backend, { fetch: fn });
    expect((await api.assignWristband("a1", ID, { replaceReason: "lost" })).wristband_id).toBe(ID);
    expect(JSON.parse(calls[0]?.init.body ?? "{}")).toEqual({ p_attendee_id: "a1", p_wristband_id: ID, p_replace_reason: "lost", p_move: false });

    answer = json({ code: "23505", message: "wristband_taken", details: "Bea Follower" }, 409);
    await expect(api.assignWristband("a1", ID)).rejects.toMatchObject({ kind: "conflict", reason: "wristband_taken", params: { owner: "Bea Follower" } });
    answer = json({ code: "23514", message: "wristband_blocked", details: "lost" }, 400);
    await expect(api.assignWristband("a1", ID)).rejects.toMatchObject({ kind: "invalid", reason: "wristband_blocked", params: { detail: "lost" } });
    // A plain Postgres message is never mistaken for a slug.
    answer = json({ code: "23514", message: "new row violates check constraint \"attendees_wristband_id_check\"" }, 400);
    await expect(api.assignWristband("a1", ID)).rejects.toMatchObject({ reason: "" });
    await expect(api.assignWristband("a1", "nope")).rejects.toMatchObject({ reason: "bad_wristband" });
  });

  it("attaches the old way on a project without assign_wristband()", async () => {
    signedIn();
    const { fn, calls } = fetchMock((call) =>
      call.url.includes("/rpc/assign_wristband") ? json({ code: "PGRST202", message: "Could not find the function" }, 404) : json([attendee({ wristband_id: ID })]),
    );
    const api = createOrganizerApi(backend, { fetch: fn });
    expect((await api.assignWristband("a1", ID)).wristband_id).toBe(ID);
    expect(calls[1]?.init.method).toBe("PATCH");
    expect(JSON.parse(calls[1]?.init.body ?? "{}")).toEqual({ wristband_id: ID });
  });
});

describe("schema 15: pass kinds, grouping, team", () => {
  const code = (id: string) => ({ id, batch: "Batch 1", base_url: "https://social.fest.test", created_at: "2026-10-31T00:00:00Z" });
  it("labels a batch with its pass kind (only when given) and relabels it", async () => {
    signedIn();
    const { fn, calls } = fetchMock(({ init }) => (init.method === "PATCH" ? new Response(null, { status: 204 }) : json([])));
    const api = createOrganizerApi(backend, { fetch: fn, newCode: (() => { let n = 0; return () => `AAAAAAA${String(n++)}`; })() });
    await api.createCodes("Battle bands", "https://social.fest.test", 1, " Battle pass ").catch(() => {});
    expect(JSON.parse(calls[0]?.init.body ?? "[]")).toEqual([{ id: "AAAAAAA0", batch: "Battle bands", base_url: "https://social.fest.test", pass_kind: "Battle pass" }]);
    expect(calls[0]?.url).toContain("select=id,batch,base_url,created_at,pass_kind");
    calls.length = 0;
    await api.createCodes("Main", "https://social.fest.test", 1).catch(() => {});
    expect(JSON.parse(calls[0]?.init.body ?? "[]")[0]).not.toHaveProperty("pass_kind");
    expect(calls[0]?.url).not.toContain("pass_kind");
    calls.length = 0;
    await api.setBatchPassKind("Battle bands", "  ");
    expect(calls[0]?.url).toBe(`${URL_}/rest/v1/wristband_codes?batch=eq.Battle%20bands`);
    expect(JSON.parse(calls[0]?.init.body ?? "{}")).toEqual({ pass_kind: null });
  });

  it("reads codes of an older project without pass kinds", async () => {
    signedIn();
    const { fn, calls } = fetchMock((call) => (call.url.includes("pass_kind") ? json({ code: "42703", message: "column wristband_codes.pass_kind does not exist" }, 400) : json([code("AAAAAAAA")])));
    const api = createOrganizerApi(backend, { fetch: fn });
    expect(await api.listCodes()).toEqual([code("AAAAAAAA")]);
    expect(calls).toHaveLength(2);
  });

  it("sends p_group only to turn grouping off, and writes team and role", async () => {
    signedIn();
    const { fn, calls } = fetchMock((call) => (call.url.includes("import_tickets") ? json({ rows: 0 }) : json([attendee({ team: "Piroufae" })])));
    const api = createOrganizerApi(backend, { fetch: fn });
    await api.importTickets("tt", [], { group: false });
    await api.importTickets("tt", [], { group: true });
    expect(JSON.parse(calls[0]?.init.body ?? "{}")).toMatchObject({ p_group: false });
    expect(JSON.parse(calls[1]?.init.body ?? "{}")).not.toHaveProperty("p_group");
    await api.updateAttendee("a1", { team: " Piroufae ", dance_role: "" });
    expect(JSON.parse(calls[2]?.init.body ?? "{}")).toEqual({ team: "Piroufae", dance_role: null });
  });
});

describe("schema 16: admins and staff; schema 21: door and score", () => {
  it("reads the session's role, staff as door, and treats an older project's organizers as admins", async () => {
    signedIn();
    let answer = json("staff");
    const { fn, calls } = fetchMock(() => answer);
    const api = createOrganizerApi(backend, { fetch: fn });
    expect(await api.myRole()).toBe("door");
    expect(calls[0]?.url).toBe(`${URL_}/rest/v1/rpc/my_organizer_role`);
    answer = json("score");
    expect(await api.myRole()).toBe("score");
    answer = json("door_score");
    expect(await api.myRole()).toBe("door_score");
    answer = json("owner");
    expect(await api.myRole()).toBeNull();
    answer = json(null);
    expect(await api.myRole()).toBeNull();
    answer = json({ code: "PGRST202", message: "Could not find the function" }, 404);
    expect(await api.myRole()).toBe("admin");
  });

  it("manages the team and maps the last-admin refusal to a reason", async () => {
    signedIn();
    let answer = json([{ email: "org@fest.test", role: "admin" }, { email: "old@fest.test", role: "staff" }]);
    const { fn, calls } = fetchMock(() => answer);
    const api = createOrganizerApi(backend, { fetch: fn });
    expect(await api.listTeam()).toEqual([{ email: "org@fest.test", role: "admin" }, { email: "old@fest.test", role: "door" }]);
    answer = json(null);
    await api.setTeamMember(" door@fest.test ", "door");
    expect(JSON.parse(calls[1]?.init.body ?? "{}")).toEqual({ p_email: "door@fest.test", p_role: "door" });
    await expect(api.setTeamMember("nope", "door")).rejects.toMatchObject({ reason: "bad_email" });
    answer = json({ code: "23514", message: "last_admin" }, 400);
    await expect(api.removeTeamMember("org@fest.test")).rejects.toMatchObject({ reason: "last_admin" });
  });

  it("sends door as staff to a project before schema 21, which has no score role", async () => {
    signedIn();
    const { fn, calls } = fetchMock((call) =>
      (JSON.parse(call.init.body ?? "{}") as { p_role?: string }).p_role === "staff" ? json(null) : json({ code: "22023", message: "bad_role" }, 400),
    );
    const api = createOrganizerApi(backend, { fetch: fn });
    await api.setTeamMember("door@fest.test", "door");
    expect(calls.map((c) => (JSON.parse(c.init.body ?? "{}") as { p_role: string }).p_role)).toEqual(["door", "staff"]);
    await expect(api.setTeamMember("score@fest.test", "score")).rejects.toMatchObject({ reason: "needs_setup" });
    await expect(api.setTeamMember("org2@fest.test", "admin")).rejects.toMatchObject({ reason: "bad_role" });
  });

  it("scans into a class and an event, and reads the scanner setup", async () => {
    signedIn();
    let answer = json({ class_points: 15, events: [{ id: "e1", name: "Battle", points: 50 }] });
    const { fn, calls } = fetchMock(() => answer);
    const api = createOrganizerApi(backend, { fetch: fn });
    expect(await api.scoreSetup()).toEqual({ classPoints: 15, events: [{ id: "e1", name: "Battle", points: 50, repeatable: false, scoreAllowed: false }] });
    answer = json({ status: "scored", name: "Sam", team: null, points: 15, total: 15 });
    const cls = { sessionRef: "sched/s1", room: "Room A", title: "Bachata 1", start: "2026-11-27T09:00:00.000Z", end: "2026-11-27T10:00:00.000Z" };
    expect(await api.scoreClass("SC0RE001", cls, "ref-1")).toMatchObject({ status: "scored", total: 15 });
    expect(calls[1]?.url).toBe(`${URL_}/rest/v1/rpc/score_class`);
    expect(JSON.parse(calls[1]?.init.body ?? "{}")).toEqual({
      p_code: "SC0RE001", p_session_ref: "sched/s1", p_room: "Room A", p_title: "Bachata 1",
      p_start: "2026-11-27T09:00:00.000Z", p_end: "2026-11-27T10:00:00.000Z", p_client_ref: "ref-1",
      p_points: null,
    });
    // A session with its own points (schema 30: a Chore Challenge worth 4) sends the override.
    answer = json({ status: "scored", name: "Sam", team: null, points: 4, total: 19 });
    expect(await api.scoreClass("SC0RE001", { ...cls, points: 4 }, "ref-1b")).toMatchObject({ status: "scored", points: 4 });
    expect((JSON.parse(calls[2]?.init.body ?? "{}") as { p_points?: number }).p_points).toBe(4);
    // A party scan sends its non-default window (schema 31: a closing scan, start → +120, no early scan).
    answer = json({ status: "scored", name: "Sam", team: null, points: 1, total: 20 });
    await api.scoreClass("SC0RE001", { ...cls, points: 1, before: 0, after: 120 }, "ref-1c");
    expect(JSON.parse(calls[3]?.init.body ?? "{}")).toMatchObject({ p_points: 1, p_before: 0, p_after: 120 });
    answer = json({ status: "already", name: "Sam", points: 0, total: 65 });
    expect(await api.scoreEvent("SC0RE001", "e1", "ref-2")).toMatchObject({ status: "already" });
    expect(JSON.parse(calls[4]?.init.body ?? "{}")).toEqual({ p_code: "SC0RE001", p_event_id: "e1", p_client_ref: "ref-2" });
    answer = json({ status: "maybe" });
    await expect(api.scoreEvent("SC0RE001", "e1", "ref-3")).rejects.toMatchObject({ kind: "server" });
  });

  it("sends the scan time (schema 22), and the scan without it to a schema-21 project", async () => {
    signedIn();
    const { fn, calls } = fetchMock((call) =>
      "p_scanned_at" in (JSON.parse(call.init.body ?? "{}") as object)
        ? json({ code: "PGRST202", message: "Could not find the function" }, 404)
        : json({ status: "closed", name: "Sam", points: 0, total: 15 }),
    );
    const api = createOrganizerApi(backend, { fetch: fn });
    const cls = { sessionRef: "sched/s1", room: "Room A", title: "Bachata 1", start: "2026-11-27T09:00:00.000Z", end: "2026-11-27T10:00:00.000Z" };
    expect(await api.scoreClass("SC0RE001", cls, "ref-1", "2026-11-27T09:05:00.000Z")).toMatchObject({ status: "closed" });
    expect(calls.map((c) => (JSON.parse(c.init.body ?? "{}") as { p_scanned_at?: string }).p_scanned_at)).toEqual(["2026-11-27T09:05:00.000Z", undefined]);
  });

  it("manages the points settings and events, and says when the project needs its newest setup", async () => {
    signedIn();
    let answer = json(20);
    const { fn, calls } = fetchMock(() => answer);
    const api = createOrganizerApi(backend, { fetch: fn });
    expect(await api.setClassPoints(20)).toBe(20);
    await expect(api.setClassPoints(0)).rejects.toMatchObject({ reason: "bad_points" });
    answer = json({ id: "e2", name: "Saturday battle", points: 30, repeatable: false, score_allowed: true });
    expect(await api.savePointsEvent({ name: "Saturday battle", points: 30, scoreAllowed: true })).toEqual({ id: "e2", name: "Saturday battle", points: 30, repeatable: false, scoreAllowed: true });
    expect(JSON.parse(calls[1]?.init.body ?? "{}")).toEqual({ p_id: null, p_name: "Saturday battle", p_points: 30, p_repeatable: false, p_score_allowed: true });
    answer = json({ code: "23503", message: "event_has_points" }, 409);
    await expect(api.removePointsEvent("e2")).rejects.toMatchObject({ reason: "event_has_points" });
    answer = json({ code: "PGRST202", message: "Could not find the function" }, 404);
    await expect(api.scoreSetup()).rejects.toMatchObject({ reason: "needs_setup" });
  });
});

describe("schema 34: team points setup carries the members' points", () => {
  it("parses members per team name and drops non-numeric ones; a schema-33 answer has none", async () => {
    signedIn();
    let answer = json({ presets: [], teams: [{ team_id: "red", points: 10 }], members: { "red house": 7, bad: "x" } });
    const { fn } = fetchMock(() => answer);
    const api = createOrganizerApi(backend, { fetch: fn });
    expect(await api.teamPointsSetup()).toEqual({ presets: [], teams: [{ teamId: "red", points: 10 }], members: { "red house": 7 } });
    answer = json({ presets: [], teams: [] });
    expect(await api.teamPointsSetup()).toEqual({ presets: [], teams: [], members: {} });
  });
});

describe("schema 17: only an admin unlinks an app account", () => {
  it("unlinks through organizer_unlink_account and maps a staff refusal", async () => {
    signedIn();
    let answer = json(attendee({ id: "a1", user_id: null }));
    const { fn, calls } = fetchMock(() => answer);
    const api = createOrganizerApi(backend, { fetch: fn });
    expect((await api.unlinkAccount("a1")).user_id).toBeNull();
    expect(calls[0]?.url).toBe(`${URL_}/rest/v1/rpc/organizer_unlink_account`);
    expect(JSON.parse(calls[0]?.init.body ?? "{}")).toEqual({ p_attendee_id: "a1" });
    answer = json(null);
    await expect(api.unlinkAccount("a1")).rejects.toMatchObject({ kind: "server" });
    answer = json({ code: "42501", message: "organizers only" }, 403);
    await expect(api.unlinkAccount("a1")).rejects.toBeInstanceOf(OrganizerApiError);
  });
});

describe("schema 18: a ticket given to a friend's email", () => {
  it("reads the given email, and steps down to schema 15's columns on a project without it", async () => {
    signedIn();
    const { fn, calls } = fetchMock((call) =>
      call.url.includes("assigned_email") ? json({ code: "42703", message: "column attendees.assigned_email does not exist" }, 400) : json([attendee({ team: null })]),
    );
    const api = createOrganizerApi(backend, { fetch: fn });
    expect(await api.listAttendees()).toEqual([attendee({ team: null })]);
    // Schema 26's columns (with assigned_email), then 18's (with it), then 15's (without it), which works.
    expect(calls.map((c) => c.url.includes(",assigned_email"))).toEqual([true, true, false]);
    expect(calls[2]?.url).toContain(",team,dance_role");
    expect(calls[2]?.url).not.toContain(",link_image_url");
  });
});

describe("a pass given by hand", () => {
  it("posts a manual ticket with the pass as its type and pass kind", async () => {
    signedIn();
    const { fn, calls } = fetchMock(() => json([{ id: "t9", attendee_id: "a1", source: "manual", external_id: "K7QX3M9", pass_kind: "Battle pass" }]));
    const api = createOrganizerApi(backend, { fetch: fn });
    expect((await api.addManualTicket("a1", { externalId: " K7QX3M9 ", passKind: " Battle pass ", holderName: "Dani" })).id).toBe("t9");
    expect(calls[0]?.url).toContain(`${URL_}/rest/v1/tickets?select=`);
    expect(calls[0]?.url).toContain(",pass_kind,");
    expect(calls[0]?.init.method).toBe("POST");
    expect(JSON.parse(calls[0]?.init.body ?? "{}")).toEqual({
      attendee_id: "a1", source: "manual", external_id: "K7QX3M9", ticket_type: "Battle pass", pass_kind: "Battle pass", holder_name: "Dani",
    });
  });

  it("marks the ticket type for a role pass (Artist/Quest Dancer) while keeping the full-pass kind", async () => {
    signedIn();
    const { fn, calls } = fetchMock(() => json([{ id: "t10", attendee_id: "a1", source: "manual", external_id: "ARTIST-K7QX3M9", pass_kind: "Full pass" }]));
    const api = createOrganizerApi(backend, { fetch: fn });
    expect((await api.addManualTicket("a1", { externalId: "ARTIST-K7QX3M9", passKind: "Full pass", ticketType: "Artist", holderName: "Dani" })).id).toBe("t10");
    expect(JSON.parse(calls[0]?.init.body ?? "{}")).toEqual({
      attendee_id: "a1", source: "manual", external_id: "ARTIST-K7QX3M9", ticket_type: "Artist", pass_kind: "Full pass", holder_name: "Dani",
    });
  });
});

describe("schema 19: an admin handles the email a ticket was given to", () => {
  it("sets or clears it through organizer_set_assigned_email, and refuses a malformed email first", async () => {
    signedIn();
    const { fn, calls } = fetchMock(() => json(attendee({ id: "a1", assigned_email: "bea@fest.test" })));
    const api = createOrganizerApi(backend, { fetch: fn });
    expect((await api.setAssignedEmail("a1", " bea@fest.test ")).assigned_email).toBe("bea@fest.test");
    expect(calls[0]?.url).toBe(`${URL_}/rest/v1/rpc/organizer_set_assigned_email`);
    expect(JSON.parse(calls[0]?.init.body ?? "{}")).toEqual({ p_attendee_id: "a1", p_email: "bea@fest.test" });
    await api.setAssignedEmail("a1", "");
    expect(JSON.parse(calls[1]?.init.body ?? "{}")).toEqual({ p_attendee_id: "a1", p_email: "" });
    await expect(api.setAssignedEmail("a1", "nope")).rejects.toMatchObject({ reason: "bad_email" });
    expect(calls).toHaveLength(2);
  });
});
