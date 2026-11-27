/**
 * @file app-settings-groups.tsx
 * @description Settings tab's app-mode groups (only shown when `page.app_mode`):
 *  - "App layout"  — home layout, which pages the home menu lists, menu button style,
 *    sub-page header, footer (the title glow lives with the site-wide page title:
 *    Pages → page → Page title)
 *  - "App install" — name, home-screen name, icon and theme colour used to make the
 *    exported site installable on phones (manifest + icons + offline worker), and
 *    with the QR code wristbands plugin on, the staff app's name (/manage installs as
 *    its own app).
 *  - "Time zone"   — the festival's IANA time zone (`app_timezone`), used to schedule
 *    bookmark reminders; editable by site owners (not admin-only).
 * Defaults come from resolveAppConfig so the panel shows exactly what renders.
 * Returned as plain `<PanelGroup>` elements (PanelList needs direct children).
 */
import { Clock, LayoutGrid, Smartphone } from "lucide-react";
import { Input } from "@/components/ui/input";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { ColorField } from "@/components/editor/shared/ColorField";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { i18nextEditor } from "@/i18n/i18n";
import { TimeZoneField } from "./TimeZoneField";
import {
  resolveAppConfig,
  type AppFooterLinks,
  type AppFooterStyle,
  type AppHeaderStyle,
  type AppHomeLayout,
  type AppMenuDepth,
  type AppMenuStyle,
} from "@/lib/public/app-config";
import type { Page } from "@/types";
import { APP_IDENTITY_MAX } from "@/schemas/page";
import { resolveAppIdentity } from "@shared/app-identity";
import { pluginSwitch } from "@shared/app-plugins";
import { PanelNote } from "@/components/editor/shared/PanelNote";

export function buildAppSettingsGroups(page: Page, updatePage: (updates: Partial<Page>) => void) {
  const t = (key: string) => i18nextEditor.t(key);
  const app = resolveAppConfig(page);

  const layoutLabel: Record<AppHomeLayout, string> = { stacked: t("Stacked"), overlay: t("Overlay") };
  const menuLabel: Record<AppMenuStyle, string> = { theme: t("Theme"), glass: t("Glass"), outline: t("Outline") };

  return [
    <PanelGroup
      key="app-layout"
      id="app-layout"
      title={t("App layout")}
      summary={`${layoutLabel[app.homeLayout]} · ${menuLabel[app.menuStyle]}`}
      icon={LayoutGrid}
    >
      <FieldRow label={t("Home screen")} help={t("Overlay puts the menu over a full-screen hero background.")}>
        <ChromeSegmented<AppHomeLayout>
          ariaLabel={t("Home screen")}
          value={app.homeLayout}
          onChange={(v) => { updatePage({ app_home_layout: v }); }}
          options={[
            { value: "stacked", label: layoutLabel.stacked },
            { value: "overlay", label: layoutLabel.overlay },
          ]}
        />
      </FieldRow>
      <FieldRow label={t("Menu buttons")} help={t("Theme uses your button style; Glass and Outline use the heading font in capitals.")}>
        <ChromeSegmented<AppMenuStyle>
          ariaLabel={t("Menu buttons")}
          value={app.menuStyle}
          onChange={(v) => { updatePage({ app_menu_style: v }); }}
          options={[
            { value: "theme", label: menuLabel.theme },
            { value: "glass", label: menuLabel.glass },
            { value: "outline", label: menuLabel.outline },
          ]}
        />
      </FieldRow>
      <FieldRow
        label={t("Home menu")}
        help={t("Top-level only lists the main pages; add a Page menu section to a page to list its sub-pages.")}
      >
        <ChromeSegmented<AppMenuDepth>
          ariaLabel={t("Home menu")}
          value={app.menuDepth}
          onChange={(v) => { updatePage({ app_menu_depth: v }); }}
          options={[
            { value: "all", label: t("All pages") },
            { value: "top", label: t("Top-level only") },
          ]}
        />
      </FieldRow>
      <FieldRow label={t("Page header")} help={t("App shows a back button and your logo centred on every page.")}>
        <ChromeSegmented<AppHeaderStyle>
          ariaLabel={t("Page header")}
          value={app.headerStyle}
          onChange={(v) => { updatePage({ app_header_style: v }); }}
          options={[
            { value: "app", label: t("App") },
            { value: "site", label: t("Menu bar") },
          ]}
        />
      </FieldRow>
      <FieldRow label={t("Footer")} help={t("Compact shows the badge and social icons on the home screen only.")}>
        <ChromeSegmented<AppFooterStyle>
          ariaLabel={t("Footer")}
          value={app.footerStyle}
          onChange={(v) => { updatePage({ app_footer_style: v }); }}
          options={[
            { value: "compact", label: t("Compact") },
            { value: "full", label: t("Full") },
          ]}
        />
      </FieldRow>
      {app.footerStyle === "compact" && (
        <FieldRow
          label={t("Contact button")}
          help={t("When the footer has more than four buttons, your contact and social links fold into one button that opens a list.")}
        >
          <ChromeSegmented<AppFooterLinks>
            ariaLabel={t("Contact button")}
            value={app.footerLinks}
            onChange={(v) => { updatePage({ app_footer_links: v }); }}
            options={[
              { value: "icons", label: t("Icons") },
              { value: "contact", label: t("“Contact” label") },
            ]}
          />
        </FieldRow>
      )}
      {app.teams && (
        <FieldRow
          label={t("Scoreboard points")}
          help={t("Hide shows “??” on every team and freezes the order where it is — ready for the big-screen reveal in /manage → Points.")}
        >
          <ChromeSegmented<"show" | "hidden">
            ariaLabel={t("Scoreboard points")}
            value={app.scoresHidden ? "hidden" : "show"}
            onChange={(v) => { updatePage({ app_scores_hidden: v === "hidden" }); }}
            options={[
              { value: "show", label: t("Show") },
              { value: "hidden", label: t("Hide (??)") },
            ]}
          />
        </FieldRow>
      )}
      {app.teams && (
        <>
          <ImageUpload
            label={t("Podium background (full-screen /podium reveal)")}
            value={page.app_podium_background ?? ""}
            onChange={(url) => { updatePage({ app_podium_background: url }); }}
            pageId={page.id}
          />
          <PanelNote>
            {t("A landscape image for the big-screen podium. Leave empty to reuse the app’s background (Hero image).")}
          </PanelNote>
        </>
      )}
      <PanelNote>
        {t("Page titles and their glow: Pages → a page → Page title.")}
      </PanelNote>
    </PanelGroup>,

    <PanelGroup
      key="app-install"
      id="app-install"
      title={t("App install")}
      summary={app.icon ? app.shortName : t("No icon yet")}
      icon={Smartphone}
    >
      <PanelNote>
        {t("Published app sites can be installed on phones (Add to Home Screen) and work offline.")}
      </PanelNote>
      <FieldRow label={t("App name")} htmlFor="app_name" help={t("Shown when installing. Defaults to the site title.")}>
        <Input
          id="app_name"
          value={page.app_name ?? ""}
          placeholder={app.name}
          maxLength={APP_IDENTITY_MAX.name}
          onChange={(e) => { updatePage({ app_name: e.target.value }); }}
        />
      </FieldRow>
      <FieldRow label={t("Home-screen name")} htmlFor="app_short_name" help={t("Label under the icon. Keep it to 12 characters.")}>
        <Input
          id="app_short_name"
          value={page.app_short_name ?? ""}
          placeholder={app.shortName}
          maxLength={APP_IDENTITY_MAX.shortName}
          onChange={(e) => { updatePage({ app_short_name: e.target.value }); }}
        />
      </FieldRow>
      {pluginSwitch(page, "wristbands") && (
        <FieldRow
          label={t("Staff app name")}
          htmlFor="app_manage_name"
          help={t("The organizer screen (/manage) installs as its own app with the Social Dance Central icon. Label under that icon.")}
        >
          <Input
            id="app_manage_name"
            value={page.app_manage_name ?? ""}
            placeholder={resolveAppIdentity(page).manageName}
            maxLength={APP_IDENTITY_MAX.shortName}
            onChange={(e) => { updatePage({ app_manage_name: e.target.value }); }}
          />
        </FieldRow>
      )}
      <ImageUpload
        label={t("App icon (square, at least 512 × 512 px)")}
        value={page.app_icon ?? ""}
        onChange={(url) => { updatePage({ app_icon: url }); }}
        pageId={page.id}
      />
      <ColorField
        label={t("Theme colour")}
        value={page.app_theme_color}
        defaultValue={app.themeColor}
        onChange={(v) => { updatePage({ app_theme_color: v }); }}
        size="md"
      />
      <ColorField
        label={t("Loading screen colour")}
        value={page.app_splash_color}
        defaultValue={app.splashColor}
        onChange={(v) => { updatePage({ app_splash_color: v }); }}
        size="md"
      />
      <PanelNote>
        {t("Background behind the app icon while the installed app opens (Android). Defaults to the page background. Phones pick up a change on the next app update; reinstall to see it at once.")}
      </PanelNote>
    </PanelGroup>,

    <PanelGroup
      key="app-timezone"
      id="app-timezone"
      title={t("Time zone")}
      summary={page.app_timezone || t("Not set")}
      icon={Clock}
    >
      <TimeZoneField value={page.app_timezone} onChange={(zone) => { updatePage({ app_timezone: zone }); }} />
    </PanelGroup>,
  ];
}
