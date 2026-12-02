/**
 * @file plugins-group.tsx
 * @description Builds AdvancedPanel's "Plugins" PanelGroup (admin-only): one
 * switch per plugin from the registry in `server/shared/app-plugins.ts` — every
 * plugin in app mode, only the ones that work `everywhere` (Store, Ticket store) on a website. Like app mode itself, which plugins a site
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
import { appPlugin, offeredPlugins, resolveAppPlugins, type AppPluginId } from "@shared/app-plugins";
import { isVapidPublicKey, resolveAppBackendConfig } from "@shared/app-backend";
import type { Page } from "@/types";
import { PanelNote } from "@/components/editor/shared/PanelNote";

const allowLocalDev = import.meta.env.DEV;

/**
 * Editor copy for every registry plugin. A `Record<AppPluginId, …>`, so a plugin
 * added to server/shared/app-plugins.ts without copy here is a type error. Thunks:
 * the strings are translated when the group renders, in the editor's language.
 */
const PLUGIN_COPY: Record<AppPluginId, () => { label: string; help: string }> = {
  teams: () => ({
    label: i18nextEditor.t("Teams & scores"),
    help: i18nextEditor.t(
      "Teams in the Schedule tab, team-coloured sessions, the Teams section and a scoreboard above the home menu.",
    ),
  }),
  my_schedule: () => ({
    label: i18nextEditor.t("My schedule"),
    help: i18nextEditor.t(
      "Visitors bookmark sessions to build their own schedule and share it as an Instagram story image.",
    ),
  }),
  notifications: () => ({
    label: i18nextEditor.t("Notifications"),
    help: i18nextEditor.t(
      "Announcements inbox, push notifications and reminders 10 minutes before bookmarked sessions. Needs the festival's app backend (App backend group below).",
    ),
  }),
  wristbands: () => ({
    label: i18nextEditor.t("QR code wristbands"),
    help: i18nextEditor.t(
      "Organizers sign in at /manage on the published app, scan the QR code on each wristband and attach it to an attendee. The same QR code opens the attendee's public profile page. Needs the festival's app backend (App backend group below).",
    ),
  }),
  accounts: () => ({
    label: i18nextEditor.t("Accounts"),
    help: i18nextEditor.t(
      "Attendees can sign in with their email (a code or a link) to keep their schedule and notifications on every phone they use. Signing in is optional. Needs the festival's app backend (App backend group below).",
    ),
  }),
  store: () => ({
    label: i18nextEditor.t("Store"),
    help: i18nextEditor.t(
      "The Store section: products imported from The Role Rotation Store, a basket and one checkout link. Works on websites and apps.",
    ),
  }),
  tickets: () => ({
    label: i18nextEditor.t("Ticket store"),
    help: i18nextEditor.t(
      "Sell your own tickets with a Ticket store section: buyers pay with Stripe without leaving the page and get their tickets by email. Orders live in the site's own database (Ticket store group below). Works on websites and apps.",
    ),
  }),
};

/** A plugin's editor label and help text (see PLUGIN_COPY). */
export function pluginCopy(id: AppPluginId): { label: string; help: string } {
  return PLUGIN_COPY[id]();
}

/**
 * The ONE lock rule of a plugin's switch, shared by the Plugins group and the
 * Notifications panel. `locked` = the plugin needs the app backend (read from the
 * registry, never hard-coded per plugin) and the backend settings are not valid.
 * `disabled` = locked AND currently off: locking only blocks switching ON, so a plugin
 * that is already on stays switchable OFF when the backend settings later become invalid.
 */
export function pluginSwitchState(
  id: AppPluginId,
  ctx: { backendOk: boolean; switchedOn: boolean },
): { locked: boolean; disabled: boolean } {
  const locked = appPlugin(id).needsBackend === true && !ctx.backendOk;
  return { locked, disabled: locked && !ctx.switchedOn };
}

export function buildPluginsGroup(page: Page, updatePage: (updates: Partial<Page>) => void) {
  // Plugins that live in the festival's app backend cannot be switched on until the
  // backend's public settings are valid (same rule the export applies).
  const backendOk = resolveAppBackendConfig(page, { allowLocalDev }) !== null;
  // The plugin contract (server/shared/app-plugins.ts): these switches show `switch`.
  const plugins = resolveAppPlugins(page, { backendOk, pushKeyOk: isVapidPublicKey(page.app_push_public_key) });
  const appMode = page.app_mode === true;
  const offered = offeredPlugins(appMode);
  const onCount = offered.filter((p) => plugins[p.id].switch).length;
  return (
    <PanelGroup id="plugins-group"
      key="app-plugins"
      title={i18nextEditor.t("Plugins")}
      summary={i18nextEditor.t("{{count}} on", { count: onCount })}
      icon={Puzzle}
    >
      <PanelNote>
        {appMode
          ? i18nextEditor.t("Optional app features. Turning one off hides it but keeps its content.")
          : i18nextEditor.t("Optional features. Turning one off hides it but keeps its content. Turn on app mode for the app-only plugins.")}
      </PanelNote>
      <div className="mt-3 space-y-3">
        {offered.map((plugin) => {
          const { label, help } = pluginCopy(plugin.id);
          const checked = plugins[plugin.id].switch;
          const { locked, disabled } = pluginSwitchState(plugin.id, { backendOk, switchedOn: checked });
          return (
            <ChromeSwitchRow
              key={plugin.id}
              label={label}
              help={locked ? `${help} ${i18nextEditor.t("Set up the app backend first.")}` : help}
              checked={checked}
              disabled={disabled}
              onChange={(checked) => { updatePage({ [plugin.field]: checked }); }}
            />
          );
        })}
      </div>
    </PanelGroup>
  );
}
