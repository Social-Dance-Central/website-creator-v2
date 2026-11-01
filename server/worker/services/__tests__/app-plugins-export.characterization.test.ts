// @vitest-environment node
/**
 * Characterization of the app-mode export (Wave 1.1/1.2 of the 2026-10-31 quality
 * audit): the plugin gates and the app identity reach the published site through
 * server.js, sw.js, index.html, manifest.webmanifest, pageData.ts and App.tsx. This
 * test runs the real generateWebapp over a matrix of {app mode} × {each plugin} ×
 * {backend valid/invalid} × {push key valid/invalid} × {time zone set/unset} (plus an
 * identity matrix) and pins a hash of every page-dependent part of those files.
 *
 * Written BEFORE the plugin-contract / app-identity refactor and required to pass
 * unchanged after it: the refactor must be byte-identical for every combination.
 * Re-recorded once on purpose for the owner decisions of 2026-11-01 (Q1–Q10: notifications
 * `ready` in server.js / sw.js / the reminder plan, one app identity rule); the PR that
 * did it lists which artifacts changed for which combinations.
 * Only the page-dependent parts are hashed (the substituted server.js lines, the
 * sw.js push defaults, the index.html app head, the whole manifest and pageData), so
 * unrelated template edits elsewhere do not churn the snapshot. A deliberate output
 * change re-records it with `npx vitest run <this file> -u` and is reviewed as such.
 */
import { createHash } from "node:crypto";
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
const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 12);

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

/** Every page-dependent part of the export, one hash per artifact. */
type Files = Awaited<ReturnType<typeof generate>>;
const reader = (files: Files) => (path: string) => files.find((f) => f.path === path)?.content ?? "<absent>";

function fingerprint(files: Files): string {
  const file = reader(files);
  const sw = file("public/sw.js");
  const html = file("index.html");
  const appTsx = file("src/App.tsx");
  const parts = {
    srv: changedLines(file("server.js"), SERVER_BASELINE),
    sw: sw === "<absent>" ? sw : (sw.split("\n").find((l) => l.startsWith("const PUSH_DEFAULTS")) ?? "no-push"),
    man: file("public/manifest.webmanifest"),
    head: [
      html.split("\n").find((l) => l.includes('name="theme-color"')) ?? "",
      between(html, "<!-- App mode: installable", "</script>"),
    ].join("\n"),
    data: file("src/data/pageData.ts"),
    app: appTsx.split("\n").filter((l) => l.includes("Manage")).join("\n"),
    files: files
      .map((f) => f.path)
      .filter((p) => p.startsWith("public/") || p === "src/pages/Manage.tsx")
      .sort()
      .join(","),
  };
  return Object.entries(parts).map(([k, v]) => `${k}:${hash(v)}`).join(" ");
}

type Combo = { key: string; page: Record<string, unknown> };

/** {app mode} × {teams on/off} × {my schedule default/off} × {notifications on/default} × {wristbands on/off} × {backend} × {push key} × {time zone}. */
function pluginMatrix(): Combo[] {
  const combos: Combo[] = [];
  for (const app of [true, false])
    for (const teams of [true, false])
      for (const mySchedule of [undefined, false])
        for (const notifications of [true, undefined])
          for (const wristbands of [true, false])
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
                  if (tz) page.app_timezone = "Europe/Madrid";
                  const key = [
                    `app=${b(app)}`, `teams=${b(teams)}`, `my=${mySchedule === undefined ? "u" : b(mySchedule)}`,
                    `notif=${notifications === undefined ? "u" : b(notifications)}`, `wrist=${b(wristbands)}`,
                    `be=${b(backend)}`, `push=${b(push)}`, `tz=${b(tz)}`,
                  ].join(" ");
                  combos.push({ key, page });
                }
  // Non-boolean stored switches resolve to each plugin's default.
  combos.push({
    key: "app=1 stringly-typed switches",
    page: {
      app_mode: true, app_teams: "true", app_my_schedule: "false", app_notifications: "true", app_wristbands: 1,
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
        all: fingerprint(files),
      };
    }
    expect(result).toMatchSnapshot();
  }, 120_000);
});
