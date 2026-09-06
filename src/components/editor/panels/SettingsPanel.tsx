/**
 * @file SettingsPanel.tsx
 * @description Settings tab — three flat <PanelGroup>s: Languages (enabled/default
 * language management), Branding (footer badge), and Language Switcher (appearance).
 * Footer information now lives in the Personalise tab.
 */

import { Languages, BadgeCheck, Globe } from "lucide-react";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { PanelList } from "@/components/editor/shared/PanelList";
import { getLanguageByCode } from "@/lib/public/languages";
import { LanguageEditor } from "./LanguageEditor";
import { LanguageSwitcherAppearance } from "./LanguageSwitcherAppearance";
import type { Page } from "@/types";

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
  const enabledLanguages = page.enabled_languages ?? ["en"];
  const defaultLanguage = page.default_language ?? "en";
  const defaultName = getLanguageByCode(defaultLanguage)?.name ?? defaultLanguage;
  const languagesSummary = `${enabledLanguages.length.toString()} · ${defaultName} default`;

  const brandingOn = page.show_footer_branding !== false;
  const brandingSummary = brandingOn ? "Badge shown" : "Hidden";

  const pickerEnabled = page.enable_language_picker === true;
  const switcherStyle = page.language_switcher_style ?? "dropdown";
  const switcherPosition = page.language_switcher_position ?? "navbar";
  // Safe: switcherStyle indexes a frozen literal map, not a mutable object.
  // eslint-disable-next-line security/detect-object-injection
  const styleLabel = SWITCHER_STYLE_LABEL[switcherStyle] ?? "Dropdown";
  const switcherSummary = pickerEnabled
    ? `${styleLabel} · ${switcherPosition.charAt(0).toUpperCase()}${switcherPosition.slice(1)}`
    : "Off";

  return (
    <PanelList scope="settings" defaultOpen="languages">
      <PanelGroup id="languages" title="Languages" summary={languagesSummary} icon={Languages}>
        <LanguageEditor page={page} updatePage={updatePage} />
      </PanelGroup>

      <PanelGroup
        id="branding"
        title="Branding"
        summary={brandingSummary}
        icon={BadgeCheck}
        toggle={{
          checked: brandingOn,
          onChange: (v) => { updatePage({ show_footer_branding: v }); },
          label: 'Show "Powered by Social Dance Central" badge',
        }}
      >
        <p className="text-[11px] text-chrome-ink-3">
          Show the “Powered by Social Dance Central” badge in your site’s footer. Turn it
          off to hide the badge on the published site.
        </p>
      </PanelGroup>

      <PanelGroup
        id="language-switcher"
        title="Language Switcher"
        summary={switcherSummary}
        icon={Globe}
        toggle={{
          checked: pickerEnabled,
          onChange: (v) => { updatePage({ enable_language_picker: v }); },
          label: "Show language picker",
        }}
      >
        <LanguageSwitcherAppearance page={page} updatePage={updatePage} />
      </PanelGroup>
    </PanelList>
  );
}
