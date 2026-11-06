/**
 * Characterization of the client-side app-mode resolution (Wave 1.1/1.2 of the
 * 2026-10-31 quality audit): what `resolveAppConfig` and the section-type plugin set
 * (`enabledPlugins`) say for every plugin × backend × push key × time zone
 * combination, and how the in-app identity (name, short name, colours, icon)
 * resolves. Recorded BEFORE the plugin-contract / app-identity refactor and required
 * to pass unchanged after it; re-recorded once on purpose for the owner decisions of
 * 2026-11-01 (Q4/Q5: one strict backend / push-key validator; Q7–Q10: one app identity
 * rule). Server-side outputs are pinned by
 * server/worker/services/__tests__/app-plugins-export.characterization.test.ts.
 */
import { describe, expect, it } from "vitest";
import { resolveAppConfig } from "../app-config";
import { enabledPlugins } from "@shared/app-plugins";
import type { Page } from "@/types";

const BACKEND_URL = "https://abcdefghijklmnopqrst.supabase.co";
const PUSH_KEY = "B" + "A".repeat(86);
const b = (v: boolean) => (v ? "1" : "0");

function pluginRows(): Record<string, string> {
  const rows: Record<string, string> = {};
  for (const app of [true, false])
    for (const teams of [true, undefined])
      for (const mySchedule of [false, undefined])
        for (const notifications of [true, undefined])
          for (const wristbands of [true, undefined])
           for (const accounts of [true, undefined])
            for (const backend of ["ok", "lax", "none"] as const)
              for (const push of [true, false])
                for (const tz of [true, false]) {
                  const page: Record<string, unknown> = { title: "Fest", app_mode: app };
                  if (teams !== undefined) page.app_teams = teams;
                  if (mySchedule !== undefined) page.app_my_schedule = mySchedule;
                  if (notifications !== undefined) page.app_notifications = notifications;
                  if (wristbands !== undefined) page.app_wristbands = wristbands;
                  if (accounts !== undefined) page.app_accounts = accounts;
                  // "lax": not a valid Supabase project URL (the client rejected it only from 2026-11-01, Q4).
                  if (backend !== "none") {
                    page.app_backend_url = backend === "ok" ? BACKEND_URL : "https://example.com/";
                    page.app_backend_anon_key = "sb_publishable_abc";
                  }
                  page.app_push_public_key = push ? PUSH_KEY : "nope";
                  if (tz) page.app_timezone = "Europe/Madrid";
                  const c = resolveAppConfig(page as Partial<Page>);
                  const key = `app=${b(app)} teams=${String(teams)} my=${String(mySchedule)} notif=${String(notifications)} wrist=${String(wristbands)} acc=${String(accounts)} be=${backend} push=${b(push)} tz=${b(tz)}`;
                  rows[key] = [
                    `enabled=${b(c.enabled)}`, `teams=${b(c.teams)}`, `my=${b(c.mySchedule)}`, `notif=${b(c.notifications)}`,
                    `acc=${b(c.accounts)}`, `rem=${b(c.reminders)}`, `banner=${b(c.installBanner)}`, `backend=${c.backend ? "y" : "n"}`,
                    `push=${c.pushPublicKey ? "y" : "n"}`, `plugins=${[...enabledPlugins(page as Partial<Page>)].join("+") || "-"}`,
                  ].join(" ");
                }
  // Stringly-typed switches resolve to each plugin's default.
  const odd = { app_mode: true, app_teams: "true", app_my_schedule: "false", app_notifications: 1, app_wristbands: "yes", app_accounts: "true" } as unknown as Partial<Page>;
  rows["app=1 stringly-typed switches"] = `teams=${b(resolveAppConfig(odd).teams)} my=${b(resolveAppConfig(odd).mySchedule)} acc=${b(resolveAppConfig(odd).accounts)} plugins=${[...enabledPlugins(odd)].join("+")}`;
  return rows;
}

describe("app-mode client resolution characterization", () => {
  it("pins resolveAppConfig's plugin flags and enabledPlugins over the full matrix", () => {
    expect(pluginRows()).toMatchSnapshot();
  });

  it("pins the in-app identity (name, short name, colours, icon)", () => {
    const cases: Record<string, Partial<Page>> = {
      "title only": { title: "Bachata Beyond 2026" },
      "rich title": { title: "<b>Bachata</b> **Beyond** &amp; Friends  2026" },
      "no title": {},
      "app name": { title: "T", app_name: "  Bachata Beyond  " },
      "app + short name": { title: "T", app_name: "Bachata Beyond", app_short_name: " BB26 " },
      "blank names": { title: "Bachata Beyond 2026", app_name: "  ", app_short_name: " " },
      "colours": { title: "T", app_theme_color: " #112233 ", app_splash_color: "10 50% 40%", color_background: "25 33% 95%" },
      "background only": { title: "T", color_background: "#ffffff" },
      "blank colours": { title: "T", app_theme_color: "  ", app_splash_color: "", color_background: "" },
      "icon": { title: "T", app_icon: " https://cdn.test/icon.png " },
      "blank icon": { title: "T", app_icon: "  " },
    };
    const out: Record<string, unknown> = {};
    for (const [key, page] of Object.entries(cases)) {
      const { name, shortName, themeColor, splashColor, icon } = resolveAppConfig({ app_mode: true, ...page });
      out[key] = { name, shortName, themeColor, splashColor, icon };
    }
    expect(out).toMatchSnapshot();
  });
});
