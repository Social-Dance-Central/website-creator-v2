/**
 * @file app-mode-group.tsx
 * @description Builds AdvancedPanel's "App mode" PanelGroup (admin-only): the
 * switch that turns a site from a regular website into a phone app (home page =
 * menu of the site's pages, editor preview locked to the phone viewport).
 * Admin-only on purpose — whether a site is an app is decided per client by SDC,
 * not by the site owner. While on it also holds the app's own admin settings
 * (Install banner); optional features are plugins, switched in the sibling
 * Plugins group (`plugins-group.tsx`).
 * Returned as a plain `<PanelGroup>` element for the same reason as
 * `ownership-group.tsx`.
 */
import { Smartphone } from "lucide-react";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { i18nextEditor } from "@/i18n/i18n";
import type { Page } from "@/types";
import { PanelNote } from "@/components/editor/shared/PanelNote";

export function buildAppModeGroup(page: Page, updatePage: (updates: Partial<Page>) => void) {
  const on = page.app_mode === true;
  return (
    <PanelGroup id="app-mode-group"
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
      <PanelNote>
        {i18nextEditor.t(
          "Show the site as a phone app: the main page becomes a menu of your pages, and the preview stays in phone view.",
        )}
      </PanelNote>
      {on && (
        <div className="mt-3">
          <ChromeSwitchRow
            label={i18nextEditor.t("Install banner")}
            help={i18nextEditor.t(
              "On phones, a small banner invites visitors to add the app to their home screen (one tap on Android, Share → Add to Home Screen steps on iPhone). Never shown on desktop or once installed.",
            )}
            checked={page.app_install_banner !== false}
            onChange={(checked) => { updatePage({ app_install_banner: checked }); }}
          />
        </div>
      )}
    </PanelGroup>
  );
}
