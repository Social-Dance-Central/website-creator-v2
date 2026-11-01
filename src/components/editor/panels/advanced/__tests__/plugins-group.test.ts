import { describe, expect, it } from "vitest";
import { APP_PLUGINS, appPlugin } from "@/lib/public/app-plugins";
import { pluginCopy, pluginSwitchState } from "../plugins-group";

describe("plugins-group editor copy", () => {
  // PLUGIN_COPY is a Record<AppPluginId, …> (a missing plugin is a type error); this
  // also catches an entry that exists but renders nothing.
  it("has a label and help text for every registry plugin", () => {
    for (const plugin of APP_PLUGINS) {
      const { label, help } = pluginCopy(plugin.id);
      expect(label.trim(), plugin.id).not.toBe("");
      expect(help.trim(), plugin.id).not.toBe("");
    }
  });
});

describe("pluginSwitchState (the one lock rule of a plugin switch)", () => {
  it("locks exactly the plugins whose registry entry needs the backend, while the backend is invalid", () => {
    for (const plugin of APP_PLUGINS) {
      const needs = appPlugin(plugin.id).needsBackend === true;
      expect(pluginSwitchState(plugin.id, { backendOk: false, switchedOn: false }), plugin.id).toEqual({ locked: needs, disabled: needs });
      expect(pluginSwitchState(plugin.id, { backendOk: true, switchedOn: false }), plugin.id).toEqual({ locked: false, disabled: false });
    }
  });

  it("locking only blocks switching ON: a plugin already on stays switchable OFF", () => {
    for (const plugin of APP_PLUGINS) {
      const needs = appPlugin(plugin.id).needsBackend === true;
      expect(pluginSwitchState(plugin.id, { backendOk: false, switchedOn: true }), plugin.id).toEqual({ locked: needs, disabled: false });
    }
  });

  it("reads needsBackend from the registry (a plugin without a backend need is never locked)", () => {
    const free = APP_PLUGINS.find((p) => p.needsBackend !== true);
    // The registry has backend-free plugins (teams, my schedule); the rule must not lock them.
    expect(free).toBeDefined();
    if (free) expect(pluginSwitchState(free.id, { backendOk: false, switchedOn: false })).toEqual({ locked: false, disabled: false });
  });
});
