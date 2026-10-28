/**
 * @file app-mode-group.tsx
 * @description Builds AdvancedPanel's "App mode" PanelGroup (admin-only): the
 * switch that turns a site from a regular website into a phone app (home page =
 * menu of the site's pages, editor preview locked to the phone viewport).
 * Admin-only on purpose — whether a site is an app is decided per client by SDC,
 * not by the site owner. With app mode on it also holds the app's optional
 * features: "Teams & scores" (`app_teams`) turns on teams in the Schedule tab,
 * team-styled sessions, the Teams section and the home-screen scoreboard. Returned as a plain `<PanelGroup>` element for the same
 * reason as `ownership-group.tsx`.
 */
import { Smartphone } from "lucide-react";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { i18nextEditor } from "@/i18n/i18n";
import type { Page } from "@/types";

export function buildAppModeGroup(page: Page, updatePage: (updates: Partial<Page>) => void) {
  const on = page.app_mode === true;
  return (
    <PanelGroup
      key="app-mode"
      title={i18nextEditor.t("App mode")}
      summary={on ? i18nextEditor.t("App") : i18nextEditor.t("Website")}
      icon={Smartphone}
      toggle={{
        checked: on,
        onChange: (checked) => { updatePage({ app_mode: checked }); },
        label: i18nextEditor.t("Enable app mode"),
      }}
    >
      <p className="text-sm text-chrome-ink-3">
        {i18nextEditor.t(
          "Show the site as a phone app: the main page becomes a menu of your pages, and the preview stays in phone view.",
        )}
      </p>
      {on && (
        <div className="mt-3">
          <ChromeSwitchRow
            label={i18nextEditor.t("Teams & scores")}
            help={i18nextEditor.t(
              "Teams in the Schedule tab, team-coloured sessions, the Teams section and a scoreboard above the home menu.",
            )}
            checked={page.app_teams === true}
            onChange={(checked) => { updatePage({ app_teams: checked }); }}
          />
        </div>
      )}
    </PanelGroup>
  );
}
