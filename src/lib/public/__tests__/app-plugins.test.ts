import { describe, it, expect } from "vitest";
import { APP_PLUGINS, appPlugin, enabledPlugins, isPluginEnabled, pluginSwitch } from "@shared/app-plugins";
import { resolveAppConfig } from "../app-config";
import { SETTINGS_JSONB_FIELDS } from "@shared/page-adapter";
import { ADMIN_ONLY_PAGE_FIELDS } from "../../../../server/collab/admin-only-fields";
import { pageSchema } from "@/schemas/page";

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

  it("validate every switch as an optional boolean on the page schema (derived from the registry)", () => {
    const shape = pageSchema.shape as unknown as Record<string, { safeParse: (v: unknown) => { success: boolean } } | undefined>;
    for (const p of APP_PLUGINS) {
      const field = shape[p.field];
      expect(field, p.field).toBeDefined();
      expect(field?.safeParse(true).success, p.field).toBe(true);
      expect(field?.safeParse(undefined).success, p.field).toBe(true);
      expect(field?.safeParse("yes").success, p.field).toBe(false);
    }
  });

  it("are admin-only on the collab server, like app mode itself", () => {
    // Admin-only = app mode (+ its own Admin setting) + every plugin switch + the
    // app backend's public settings + the published app's address (where the
    // organizer's token may be sent) and the staff app's address (where organizers
    // sign in) and the Ticket store's database and payments (buyers' orders and money) — nothing more, nothing less.
    const appMode = ["app_mode", "app_install_banner"];
    const pluginSwitches = APP_PLUGINS.map((p) => p.field);
    const appBackendPublicSettings = ["app_backend_url", "app_backend_anon_key", "app_push_public_key"];
    const publishedApp = ["app_published_url", "app_manage_url"];
    const ticketStore = ["ticket_db_url", "ticket_stripe_mode", "ticket_stripe_publishable_key", "ticket_stripe_account", "ticket_fee_percent", "ticket_fee_fixed"];
    expect([...ADMIN_ONLY_PAGE_FIELDS].sort()).toEqual(
      [...appMode, ...pluginSwitches, ...appBackendPublicSettings, ...publishedApp, ...ticketStore].sort(),
    );
  });

  it("keep the festival time zone editable by site owners (not admin-only)", () => {
    expect(ADMIN_ONLY_PAGE_FIELDS.has("app_timezone")).toBe(false);
  });

  it("marks the backend-bound plugins and keeps wristbands off by default, only inside app mode", () => {
    expect(appPlugin("wristbands")).toMatchObject({ field: "app_wristbands", defaultOn: false, needsBackend: true });
    expect(appPlugin("notifications").needsBackend).toBe(true);
    expect(appPlugin("teams").needsBackend).toBeUndefined();
    expect(isPluginEnabled({ app_mode: true }, "wristbands")).toBe(false);
    expect(isPluginEnabled({ app_mode: true, app_wristbands: true }, "wristbands")).toBe(true);
    expect(isPluginEnabled({ app_mode: false, app_wristbands: true }, "wristbands")).toBe(false);
  });

  it("keep notifications off by default and only inside app mode", () => {
    expect(isPluginEnabled({ app_mode: true }, "notifications")).toBe(false);
    expect(isPluginEnabled({ app_mode: true, app_notifications: true }, "notifications")).toBe(true);
    expect(isPluginEnabled({ app_mode: false, app_notifications: true }, "notifications")).toBe(false);
  });
});
