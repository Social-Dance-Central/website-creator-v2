import { describe, it, expect } from "vitest";
import { APP_PLUGINS, enabledPlugins, isPluginEnabled, pluginSwitch } from "../app-plugins";
import { resolveAppConfig } from "../app-config";
import { SETTINGS_JSONB_FIELDS } from "@shared/page-adapter";
import { ADMIN_ONLY_PAGE_FIELDS } from "../../../../server/collab/admin-only-fields";

describe("app plugins", () => {
  it("are all off outside app mode, whatever their switch says", () => {
    const page = { app_mode: false, app_teams: true, app_my_schedule: true };
    for (const p of APP_PLUGINS) expect(isPluginEnabled(page, p.id)).toBe(false);
    expect(enabledPlugins(page).size).toBe(0);
    // The stored switch survives for when app mode comes back.
    expect(pluginSwitch(page, "teams")).toBe(true);
  });

  it("fall back to each plugin's default when unset", () => {
    expect(isPluginEnabled({ app_mode: true }, "teams")).toBe(false);
    expect(isPluginEnabled({ app_mode: true }, "my_schedule")).toBe(true);
    expect([...enabledPlugins({ app_mode: true })]).toEqual(["my_schedule"]);
  });

  it("follow an explicit switch", () => {
    const page = { app_mode: true, app_teams: true, app_my_schedule: false };
    expect([...enabledPlugins(page)]).toEqual(["teams"]);
  });

  it("feed resolveAppConfig", () => {
    expect(resolveAppConfig({ app_mode: true, app_teams: true })).toMatchObject({ teams: true, mySchedule: true });
    expect(resolveAppConfig({ app_mode: true, app_my_schedule: false })).toMatchObject({ teams: false, mySchedule: false });
  });

  it("resolve the App mode install banner setting: on by default, apps only", () => {
    expect(resolveAppConfig({ app_mode: true })).toMatchObject({ installBanner: true });
    expect(resolveAppConfig({ app_mode: true, app_install_banner: false })).toMatchObject({ installBanner: false });
    expect(resolveAppConfig({ app_install_banner: true })).toMatchObject({ installBanner: false });
  });

  it("store every switch in page_settings.settings", () => {
    for (const p of APP_PLUGINS) expect(SETTINGS_JSONB_FIELDS).toContain(p.field);
  });

  it("are admin-only on the collab server, like app mode itself", () => {
    expect([...ADMIN_ONLY_PAGE_FIELDS].sort()).toEqual(
      ["app_mode", "app_install_banner", ...APP_PLUGINS.map((p) => p.field)].sort(),
    );
  });
});
