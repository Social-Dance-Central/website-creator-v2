// @vitest-environment node
/**
 * Characterization of the app-mode export (Wave 1.1/1.2 of the 2026-10-31 quality
 * audit): the plugin gates and the app identity reach the published site through
 * server.js, sw.js, index.html, manifest.webmanifest, pageData.ts and App.tsx. This
 * test runs the real generateWebapp over a matrix of {app mode} × {each plugin} ×
 * {backend valid/invalid} × {push key valid/invalid} × {time zone set/unset} (plus an
 * identity matrix) and pins a READABLE summary of every page-dependent part of those files
 * (booleans and short values per artifact, e.g. `backend{url=… push=true} reminders{sessions=1 …}`),
 * so a snapshot diff says WHAT changed for which combination.
 *
 * Written BEFORE the plugin-contract / app-identity refactor and required to pass
 * unchanged after it: the refactor must be byte-identical for every combination.
 * Re-recorded once on purpose for the owner decisions of 2026-11-01 (Q1–Q10: notifications
 * `ready` in server.js / sw.js / the reminder plan, one app identity rule); the PR that
 * did it lists which artifacts changed for which combinations.
 * Only the page-dependent parts are summarised (the substituted server.js lines, the
 * sw.js push defaults, the index.html app head, the manifest and the app_* fields of
 * pageData), so unrelated template edits elsewhere do not churn the snapshot. A deliberate
 * output change re-records it with `npx vitest run <this file> -u` and is reviewed as such.
 * (The byte-level server.js snapshot lives in server-js-snapshot.test.ts.)
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../../config/env.js", () => ({
  // R2 "configured" so the live-scores gate is reachable and no media is downloaded.
  env: {
    R2_ENDPOINT: "https://r2.example.test",
    R2_ACCESS_KEY: "test-access",
    R2_SECRET_KEY: "test-secret",
    NODE_ENV: "production",
  } as Record<string, string | undefined>,
}));

import { EXPECTED_APP_SCHEMA_VERSION } from "../../../shared/app-backend.js";
import { generateWebapp } from "../webapp-generator.js";
import { generateServerJs } from "../../templates/scaffold.js";

const BACKEND_URL = "https://abcdefghijklmnopqrst.supabase.co";
const VAPID = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString("base64url");
const FIXED_NOW = 1_767_225_600_000; // 2026-01-01T00:00:00Z: a stable build id
const b = (v: boolean) => (v ? "1" : "0");

const schedule = {
  id: "9b2f8f0e-1c1d-4d39-9d0a-6b0d7c1e2f3a",
  type: "schedule",
  show: true,
  layout: "full",
  label: "Schedule",
  sort_order: 1,
  content: {
    days: [{ id: "fri", label: "Friday", date: "2027-03-26" }],
    rooms: [{ id: "r1", name: "Sala" }],
    sessions: [{ id: "s-1", dayId: "fri", title: "Bachata basics", start: "18:00", roomId: "r1" }],
  },
};

function basePage(over: Record<string, unknown>): Record<string, unknown> {
  return {
    id: "11111111-2222-4333-8444-555555555555",
    slug: "fest",
    title: "Bachata Beyond 2026",
    default_language: "en",
    color_background: "25 33% 95%",
    sections: [schedule],
    ...over,
  };
}

/** Lines of `generated` that differ from `baseline` (same line count: substituted values are single-line JSON). */
function changedLines(generated: string, baseline: string): string {
  const a = generated.split("\n");
  const b = baseline.split("\n");
  if (a.length !== b.length) return `LINECOUNT ${String(a.length)}/${String(b.length)}\n${generated}`;
  return a.filter((line, i) => line !== b[i]).join("\n");
}

function between(text: string, start: string, end: string): string {
  const i = text.indexOf(start);
  if (i < 0) return "";
  const j = text.indexOf(end, i);
  return text.slice(i, j < 0 ? undefined : j + end.length);
}

const SERVER_BASELINE = generateServerJs();

async function generate(pageData: Record<string, unknown>, root: string) {
  const project = mkdtempSync(join(root, "x-"));
  const output = await generateWebapp(
    { pageData, supabaseUrl: "https://example.supabase.co", supabaseAnonKey: "fixture" },
    project,
  );
  rmSync(project, { recursive: true, force: true });
  expect(output.success).toBe(true);
  return output.files;
}

type Files = Awaited<ReturnType<typeof generate>>;
const reader = (files: Files) => (path: string) => files.find((f) => f.path === path)?.content ?? "<absent>";

/** A short, readable rendering of a substituted JSON value: long strings and arrays are counted, not dumped. */
function brief(value: unknown): string {
  if (value === null || typeof value === "boolean" || typeof value === "number") return String(value);
  if (typeof value === "string") return value.length > 60 ? `<${String(value.length)} chars>` : JSON.stringify(value);
  if (Array.isArray(value)) return `[${String(value.length)}]`;
  if (typeof value === "object")
    return `{${Object.entries(value as Record<string, unknown>).map(([k, v]) => `${k}=${brief(v)}`).join(" ")}}`;
  return typeof value;
}

/** The substituted server.js constants that differ from the default render, one readable token each. */
function serverTokens(serverJs: string): string[] {
  const out: string[] = [];
  for (const line of changedLines(serverJs, SERVER_BASELINE).split("\n")) {
    const m = /^const ([A-Z_]+) = (.*);$/.exec(line);
    if (!m) {
      if (line) out.push(`unparsed:${line.slice(0, 80)}`);
      continue;
    }
    const name = m[1] as string;
    const value = JSON.parse(m[2] as string) as Record<string, unknown> | string;
    if (name === "APP_REMINDERS" && typeof value === "object") {
      const sessions = (value.sessions as Array<Record<string, unknown>> | undefined) ?? [];
      const first = sessions[0];
      const firstAt = first ? { ...first, at: new Date(first.at as number).toISOString() } : null;
      out.push(`${name}{leadMinutes=${String(value.leadMinutes)} sessions=${String(sessions.length)} first=${firstAt ? JSON.stringify(firstAt) : "none"}}`);
    } else if (name === "APP_BACKEND" && typeof value === "object") {
      // The schema version is the shared constant, not a literal: a schema bump never needs a snapshot update.
      const version = value.expectedSchemaVersion === EXPECTED_APP_SCHEMA_VERSION ? "<EXPECTED_APP_SCHEMA_VERSION>" : value.expectedSchemaVersion;
      out.push(`${name}=${brief({ ...value, expectedSchemaVersion: version })}`);
    } else if (name === "LIVE_SCORES_URL") {
      out.push(`${name}=${value === "" ? "off" : "on"}`);
    } else {
      out.push(`${name}=${brief(value)}`);
    }
  }
  return out;
}

/** The page-dependent app_* fields that reached src/data/pageData.ts, strings shortened. */
function pageDataApp(source: string): string {
  const json = source.slice(source.indexOf("= {") + 2, source.lastIndexOf("} as Page") + 1);
  const page = JSON.parse(json) as Record<string, unknown>;
  const fields = Object.entries(page).filter(([k]) => k.startsWith("app_")).map(([k, v]) => `${k}=${brief(v)}`);
  return fields.length ? fields.join(" ") : "no app_* fields";
}

/** Every page-dependent part of the export as one readable line. */
function fingerprint(files: Files): string {
  const file = reader(files);
  const sw = file("public/sw.js");
  const html = file("index.html");
  const manifestText = file("public/manifest.webmanifest");
  const manifest = manifestText === "<absent>" ? null : (JSON.parse(manifestText) as Record<string, unknown>);
  const appBlock = between(html, "<!-- App mode: installable", "</script>");
  const sdcApp = /window\.__SDC_APP__ = (\{[^}]*\})/.exec(appBlock)?.[1];
  const sdc = sdcApp ? (JSON.parse(sdcApp) as Record<string, unknown>) : null;
  const paths = new Set(files.map((f) => f.path));
  const parts = [
    `server.js: ${serverTokens(file("server.js")).join("\n    ") || "default"}`,
    `sw.js: ${sw === "<absent>" ? "absent" : (sw.split("\n").find((l) => l.startsWith("const PUSH_DEFAULTS")) ?? "no push handlers")}`,
    `manifest: ${manifest ? `name=${JSON.stringify(manifest.name)} short=${JSON.stringify(manifest.short_name)} theme=${JSON.stringify(manifest.theme_color)} bg=${JSON.stringify(manifest.background_color)}` : "absent"}`,
    `index.html: theme-color=${/name="theme-color" content="([^"]*)"/.exec(html)?.[1] ?? "none"} appHead=${b(appBlock !== "")} liveScores=${sdc ? String(sdc.liveScores) : "n/a"}`,
    `pageData: ${pageDataApp(file("src/data/pageData.ts"))}`,
    `App.tsx: manageRoute=${b(file("src/App.tsx").includes('path="/manage"'))}`,
    `files: ${["public/manifest.webmanifest", "public/sw.js", "src/pages/Manage.tsx"].map((p) => `${p.split("/").pop() as string}=${b(paths.has(p))}`).join(" ")}`,
  ];
  return parts.join("\n  ");
}

type Combo = { key: string; page: Record<string, unknown> };

/** {app mode} × {teams on/off} × {my schedule default/off} × {notifications on/default} × {wristbands on/off} × {accounts on/default} × {backend} × {push key} × {time zone}. */
function pluginMatrix(): Combo[] {
  const combos: Combo[] = [];
  for (const app of [true, false])
    for (const teams of [true, false])
      for (const mySchedule of [undefined, false])
        for (const notifications of [true, undefined])
          for (const wristbands of [true, false])
           for (const accounts of [true, undefined])
            for (const backend of [true, false])
              for (const push of [true, false])
                for (const tz of [true, false]) {
                  const page: Record<string, unknown> = {
                    app_mode: app,
                    app_teams: teams,
                    app_wristbands: wristbands,
                    app_backend_url: backend ? BACKEND_URL : "https://example.com",
                    app_backend_anon_key: "sb_publishable_abc",
                    app_push_public_key: push ? VAPID : "not-a-key",
                  };
                  if (mySchedule !== undefined) page.app_my_schedule = mySchedule;
                  if (notifications !== undefined) page.app_notifications = notifications;
                  if (accounts !== undefined) page.app_accounts = accounts;
                  if (tz) page.app_timezone = "Europe/Madrid";
                  const key = [
                    `app=${b(app)}`, `teams=${b(teams)}`, `my=${mySchedule === undefined ? "u" : b(mySchedule)}`,
                    `notif=${notifications === undefined ? "u" : b(notifications)}`, `wrist=${b(wristbands)}`,
                    `acc=${accounts === undefined ? "u" : b(accounts)}`, `be=${b(backend)}`, `push=${b(push)}`, `tz=${b(tz)}`,
                  ].join(" ");
                  combos.push({ key, page });
                }
  // Non-boolean stored switches resolve to each plugin's default.
  combos.push({
    key: "app=1 stringly-typed switches",
    page: {
      app_mode: true, app_teams: "true", app_my_schedule: "false", app_notifications: "true", app_wristbands: 1, app_accounts: "true",
      app_backend_url: BACKEND_URL, app_backend_anon_key: "sb_publishable_abc", app_push_public_key: VAPID,
      app_timezone: "Europe/Madrid",
    },
  });
  return combos;
}

/** App identity: name / short name / title markup / colours. */
function identityMatrix(): Combo[] {
  // Notifications `ready` (a valid backend and push key: since the owner decisions of
  // 2026-11-01 sw.js ships push handlers only then) so sw.js carries the push defaults
  // (the app name as notification title).
  const app = {
    app_mode: true, app_notifications: true,
    app_backend_url: BACKEND_URL, app_backend_anon_key: "sb_publishable_abc", app_push_public_key: VAPID,
  };
  return [
    { key: "id: title only", page: { ...app } },
    { key: "id: long title, no app name", page: { ...app, title: "Bachata Beyond Festival 2026" } },
    { key: "id: rich title", page: { ...app, title: "<b>Bachata</b> **Beyond** &amp; Friends  2026" } },
    { key: "id: app name", page: { ...app, app_name: "  Bachata Beyond  " } },
    { key: "id: app + short name", page: { ...app, app_name: "Bachata Beyond", app_short_name: " BB26 " } },
    { key: "id: blank names", page: { ...app, app_name: "   ", app_short_name: "  " } },
    { key: "id: no title", page: { ...app, title: undefined } },
    { key: "id: html-unsafe names", page: { ...app, app_name: `B&B "26" <x>`, app_short_name: `<B&B>` } },
    { key: "id: hex colours", page: { ...app, app_theme_color: "#112233", app_splash_color: "#445566", color_background: "#ffffff" } },
    { key: "id: hsl triplet colours", page: { ...app, app_theme_color: "10 50% 40%", app_splash_color: " 20 30% 40% " } },
    { key: "id: unsafe colours", page: { ...app, app_theme_color: "red;}body{x", app_splash_color: "url(x)", color_background: "#zzz" } },
    { key: "id: blank colours", page: { ...app, app_theme_color: "  ", app_splash_color: "", color_background: undefined } },
    { key: "id: website (no app mode)", page: { title: "Site", app_name: "Ignored", app_theme_color: "#000000" } },
  ];
}

describe("app-mode export characterization (plugin gates + app identity)", () => {
  let root = "";
  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "app-plugins-char-"));
    vi.spyOn(Date, "now").mockReturnValue(FIXED_NOW);
  });
  afterAll(() => {
    vi.restoreAllMocks();
    rmSync(root, { recursive: true, force: true });
  });

  it("pins every plugin-gated artifact over the plugin × backend × push key × time zone matrix", async () => {
    const result: Record<string, string> = {};
    for (const { key, page } of pluginMatrix()) result[key] = fingerprint(await generate(basePage(page), root));
    expect(result).toMatchSnapshot();
  }, 300_000);

  it("the Accounts plugin is client-only: switching it changes only the app_accounts flag baked into pageData", async () => {
    // (The matrix above records `acc=1` and `acc=u` rows; this states the invariant directly.)
    const withoutPageData = (text: string) => text.split("\n").filter((l) => !l.trim().startsWith("pageData:")).join("\n");
    for (const app of [true, false])
      for (const notifications of [true, undefined]) {
        const page = {
          app_mode: app, app_notifications: notifications, app_backend_url: BACKEND_URL,
          app_backend_anon_key: "sb_publishable_abc", app_push_public_key: VAPID, app_timezone: "Europe/Madrid",
        };
        const without = await generate(basePage(page), root);
        const withAccounts = await generate(basePage({ ...page, app_accounts: true }), root);
        expect(withoutPageData(fingerprint(withAccounts))).toBe(withoutPageData(fingerprint(without)));
        expect(fingerprint(withAccounts)).toContain("app_accounts=true");
        expect(fingerprint(without)).not.toContain("app_accounts");
      }
  }, 60_000);

  it("pins the manifest, iOS title and theme colour over the identity matrix", async () => {
    const result: Record<string, unknown> = {};
    for (const { key, page } of identityMatrix()) {
      const files = await generate(basePage(page), root);
      const file = reader(files);
      const manifest = file("public/manifest.webmanifest");
      const html = file("index.html").split("\n");
      // Readable on purpose: this documents how each surface resolves the identity today.
      result[key] = {
        manifest: manifest === "<absent>" ? manifest : (({ name, short_name, theme_color, background_color }) => ({ name, short_name, theme_color, background_color }))(JSON.parse(manifest) as Record<string, unknown>),
        headThemeColor: html.find((l) => l.includes('name="theme-color"'))?.trim(),
        iosTitle: html.find((l) => l.includes("apple-mobile-web-app-title"))?.trim() ?? null,
        sw: file("public/sw.js").split("\n").find((l) => l.startsWith("const PUSH_DEFAULTS")) ?? null,
      };
    }
    expect(result).toMatchSnapshot();
  }, 120_000);
});
