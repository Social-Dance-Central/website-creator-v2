import { describe, expect, it } from "vitest";
import { APP_PLUGINS } from "@/lib/public/app-plugins";
import { pluginCopy } from "../plugins-group";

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
