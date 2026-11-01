/**
 * @file SettingsPanel.tsx
 * @description Settings tab — app-mode groups (App layout / App install, only in
 * app mode) plus three flat <PanelGroup>s: Languages (enabled/default
 * language management), Branding (footer badge), and Language Switcher (appearance).
 * Footer information now lives in the Personalise tab.
 */

import { Languages, BadgeCheck, Globe } from "lucide-react";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { PanelList } from "@/components/editor/shared/PanelList";
import { getLanguageByCode } from "@/lib/public/languages";
import { LanguageEditor } from "./LanguageEditor";
import { LanguageSwitcherAppearance } from "./LanguageSwitcherAppearance";
import { buildAppSettingsGroups } from "./settings/app-settings-groups";
import { useTranslation } from "react-i18next";
import type { Page } from "@/types";
import { PanelNote } from "@/components/editor/shared/PanelNote";

interface SettingsPanelProps {
  page: Page;
  updatePage: (updates: Partial<Page>) => void;
}

// Short labels for the Language Switcher summary, e.g. "Flags · Floating".
const SWITCHER_STYLE_LABEL: Record<string, string> = {
  dropdown: "Dropdown",
  "flags-only": "Flags",
  "full-names": "Names",
  compact: "Compact",
};

export function SettingsPanel({ page, updatePage }: SettingsPanelProps) {
  const { t } = useTranslation("editor");
  const enabledLanguages = page.enabled_languages ?? ["en"];
  const defaultLanguage = page.default_language ?? "en";
  const defaultName = getLanguageByCode(defaultLanguage)?.name ?? defaultLanguage;
  const languagesSummary = t("{{count}} · {{name}} default", {
    count: enabledLanguages.length,
    name: defaultName,
  });

  const brandingOn = page.show_footer_branding !== false;
  const brandingSummary = brandingOn ? t("Badge shown") : t("Hidden");

  const pickerEnabled = page.enable_language_picker === true;
  const switcherStyle = page.language_switcher_style ?? "dropdown";
  const switcherPosition = page.language_switcher_position ?? "navbar";
  // Safe: switcherStyle indexes a frozen literal map, not a mutable object.
  const styleLabel = t(SWITCHER_STYLE_LABEL[switcherStyle] ?? "Dropdown");
  const switcherSummary = pickerEnabled
    ? `${styleLabel} · ${switcherPosition.charAt(0).toUpperCase()}${switcherPosition.slice(1)}`
    : t("Off");

  return (
    <PanelList scope="settings" toolbar>
      {page.app_mode === true && buildAppSettingsGroups(page, updatePage)}
      <PanelGroup id="languages" title={t("Languages")} summary={languagesSummary} icon={Languages}>
        <LanguageEditor page={page} updatePage={updatePage} />
      </PanelGroup>

      <PanelGroup
        id="branding"
        title={t("Branding")}
        summary={brandingSummary}
        icon={BadgeCheck}
        toggle={{
          checked: brandingOn,
          onChange: (v) => { updatePage({ show_footer_branding: v }); },
          label: t('Show "Powered by Social Dance Central" badge'),
        }}
      >
        <PanelNote>
          {t("Show the “Powered by Social Dance Central” badge in your site’s footer. Turn it off to hide the badge on the published site.")}
        </PanelNote>
      </PanelGroup>

      <PanelGroup
        id="language-switcher"
        title={t("Language Switcher")}
        summary={switcherSummary}
        icon={Globe}
        toggle={{
          checked: pickerEnabled,
          onChange: (v) => { updatePage({ enable_language_picker: v }); },
          label: t("Show language picker"),
        }}
      >
        <LanguageSwitcherAppearance page={page} updatePage={updatePage} />
      </PanelGroup>
    </PanelList>
  );
}
