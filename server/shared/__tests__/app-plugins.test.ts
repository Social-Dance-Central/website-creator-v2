import { describe, expect, it } from "vitest";
import {
  APP_PLUGINS,
  APP_PLUGIN_FIELDS,
  enabledPlugins,
  isPluginEnabled,
  offeredPlugins,
  resolveAppPlugins,
  type AppPluginContext,
} from "../app-plugins.js";
import { SETTINGS_JSONB_FIELDS } from "../page-adapter.js";
import { ADMIN_ONLY_PAGE_FIELDS } from "../../collab/admin-only-fields.js";

const CONTEXTS: AppPluginContext[] = [
  { backendOk: true, pushKeyOk: true },
  { backendOk: true, pushKeyOk: false },
  { backendOk: false, pushKeyOk: true },
  { backendOk: false, pushKeyOk: false },
];

describe("resolveAppPlugins", () => {
  it("resolves switch (stored or default), enabled (+ app mode) and ready (+ needs)", () => {
    const page = { app_mode: true, app_teams: true, app_notifications: true, app_wristbands: true, app_accounts: true };
    expect(resolveAppPlugins(page, { backendOk: true, pushKeyOk: true })).toEqual({
      teams: { switch: true, enabled: true, ready: true },
      my_schedule: { switch: true, enabled: true, ready: true },
      notifications: { switch: true, enabled: true, ready: true },
      wristbands: { switch: true, enabled: true, ready: true },
      accounts: { switch: true, enabled: true, ready: true },
      store: { switch: false, enabled: false, ready: false },
      tickets: { switch: false, enabled: false, ready: false },
    });
    // No push key: only Notifications needs one.
    const noPush = resolveAppPlugins(page, { backendOk: true, pushKeyOk: false });
    expect(noPush.notifications).toEqual({ switch: true, enabled: true, ready: false });
    expect(noPush.wristbands.ready).toBe(true);
    expect(noPush.accounts.ready).toBe(true);
    // No backend: every backend-bound plugin stay enabled but not ready.
    const noBackend = resolveAppPlugins(page, { backendOk: false, pushKeyOk: true });
    expect(noBackend.notifications.ready).toBe(false);
    expect(noBackend.wristbands).toEqual({ switch: true, enabled: true, ready: false });
    expect(noBackend.accounts).toEqual({ switch: true, enabled: true, ready: false });
    expect(noBackend.teams.ready).toBe(true);
  });

  it("keeps the switch but turns every app-only plugin off outside app mode", () => {
    const resolved = resolveAppPlugins({ app_mode: false, app_teams: true }, { backendOk: true, pushKeyOk: true });
    expect(resolved.teams).toEqual({ switch: true, enabled: false, ready: false });
    expect(resolved.my_schedule).toEqual({ switch: true, enabled: false, ready: false });
  });

  it("enables an `everywhere` plugin (Store) on websites too", () => {
    const site = { app_mode: false, app_store: true };
    expect(resolveAppPlugins(site, { backendOk: false, pushKeyOk: false }).store).toEqual({ switch: true, enabled: true, ready: true });
    expect(isPluginEnabled(site, "store")).toBe(true);
    expect([...enabledPlugins(site)]).toEqual(["store"]);
    expect(isPluginEnabled({ app_mode: true, app_store: false }, "store")).toBe(false);
    expect(isPluginEnabled({}, "store")).toBe(false);
  });

  it("enables the Ticket store on websites too, without the festival backend", () => {
    const site = { app_mode: false, app_tickets: true };
    expect(resolveAppPlugins(site, { backendOk: false, pushKeyOk: false }).tickets).toEqual({ switch: true, enabled: true, ready: true });
    expect([...enabledPlugins(site)]).toEqual(["tickets"]);
    expect(isPluginEnabled({}, "tickets")).toBe(false);
  });

  it("offers every plugin in app mode and only the `everywhere` ones on a website", () => {
    expect(offeredPlugins(true).map((p) => p.id)).toEqual(APP_PLUGINS.map((p) => p.id));
    expect(offeredPlugins(false).map((p) => p.id)).toEqual(["store", "tickets"]);
  });

  it("treats a non-boolean stored value as unset (the plugin's default)", () => {
    const resolved = resolveAppPlugins({ app_mode: true, app_teams: "true", app_my_schedule: "false" }, { backendOk: true, pushKeyOk: true });
    expect(resolved.teams.switch).toBe(false);
    expect(resolved.my_schedule.switch).toBe(true);
  });

  it("isPluginEnabled / enabledPlugins are its `enabled` level, whatever the context", () => {
    const pages = [
      {},
      { app_mode: true },
      { app_mode: true, app_teams: true, app_my_schedule: false, app_notifications: true, app_wristbands: true },
      { app_mode: false, app_teams: true, app_notifications: true },
      { app_mode: "true", app_teams: true },
    ];
    for (const page of pages) {
      for (const ctx of CONTEXTS) {
        const resolved = resolveAppPlugins(page, ctx);
        for (const p of APP_PLUGINS) {
          expect(isPluginEnabled(page, p.id)).toBe(resolved[p.id].enabled);
          expect(enabledPlugins(page).has(p.id)).toBe(resolved[p.id].enabled);
        }
      }
    }
  });
});

describe("fields derived from the plugin registry", () => {
  it("lists every plugin field once, in registry order", () => {
    expect(APP_PLUGIN_FIELDS).toEqual(APP_PLUGINS.map((p) => p.field));
    expect(new Set(APP_PLUGIN_FIELDS).size).toBe(APP_PLUGINS.length);
  });

  it("persists and guards every plugin switch (pageSchema: src/lib/public/__tests__/app-plugins.test.ts)", () => {
    for (const field of APP_PLUGIN_FIELDS) {
      expect(SETTINGS_JSONB_FIELDS).toContain(field);
      expect(ADMIN_ONLY_PAGE_FIELDS.has(field)).toBe(true);
    }
  });
});
