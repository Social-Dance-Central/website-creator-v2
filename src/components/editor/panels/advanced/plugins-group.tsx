/**
 * @file plugins-group.tsx
 * @description Builds AdvancedPanel's "Plugins" PanelGroup (admin-only, shown
 * only in app mode): one switch per app-mode plugin from the registry in
 * `src/lib/public/app-plugins.ts`. Like app mode itself, which plugins a site
 * gets is decided per client by SDC, not by the site owner; owners then use
 * the plugin (e.g. Teams in the Schedule tab). Switching a plugin off hides it
 * everywhere but keeps its data. The editor copy for each plugin lives here so
 * the registry stays export-safe. Returned as a plain `<PanelGroup>` element
 * for the same reason as `ownership-group.tsx`.
 */
import { Puzzle } from "lucide-react";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { i18nextEditor } from "@/i18n/i18n";
import { APP_PLUGINS, pluginSwitch, type AppPluginId } from "@/lib/public/app-plugins";
import type { Page } from "@/types";

function pluginCopy(id: AppPluginId): { label: string; help: string } {
  switch (id) {
    case "teams":
      return {
        label: i18nextEditor.t("Teams & scores"),
        help: i18nextEditor.t(
          "Teams in the Schedule tab, team-coloured sessions, the Teams section and a scoreboard above the home menu.",
        ),
      };
    case "my_schedule":
      return {
        label: i18nextEditor.t("My schedule"),
        help: i18nextEditor.t(
          "Visitors bookmark sessions to build their own schedule and share it as an Instagram story image.",
        ),
      };
    case "install_banner":
      return {
        label: i18nextEditor.t("Install banner"),
        help: i18nextEditor.t(
          "On phones, a small banner invites visitors to add the app to their home screen (one tap on Android, Share → Add to Home Screen steps on iPhone). Never shown on desktop or once installed.",
        ),
      };
  }
}

export function buildPluginsGroup(page: Page, updatePage: (updates: Partial<Page>) => void) {
  const onCount = APP_PLUGINS.filter((p) => pluginSwitch(page, p.id)).length;
  return (
    <PanelGroup
      key="app-plugins"
      title={i18nextEditor.t("Plugins")}
      summary={i18nextEditor.t("{{count}} on", { count: onCount })}
      icon={Puzzle}
    >
      <p className="text-sm text-chrome-ink-3">
        {i18nextEditor.t("Optional app features. Turning one off hides it but keeps its content.")}
      </p>
      <div className="mt-3 space-y-3">
        {APP_PLUGINS.map((plugin) => {
          const { label, help } = pluginCopy(plugin.id);
          return (
            <ChromeSwitchRow
              key={plugin.id}
              label={label}
              help={help}
              checked={pluginSwitch(page, plugin.id)}
              onChange={(checked) => { updatePage({ [plugin.field]: checked }); }}
            />
          );
        })}
      </div>
    </PanelGroup>
  );
}
