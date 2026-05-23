/**
 * @file SettingsPanel.tsx
 * @description Settings tab — language management and switcher appearance.
 */

import { FooterInfoEditor } from "./FooterInfoEditor";
import { LanguageEditor } from "./LanguageEditor";
import type { Page } from "@/types";

interface SettingsPanelProps {
  page: Page;
  updatePage: (updates: Partial<Page>) => void;
}

export function SettingsPanel({ page, updatePage }: SettingsPanelProps) {
  return (
    <div className="space-y-6">
      <FooterInfoEditor page={page} updatePage={updatePage} />
      <LanguageEditor page={page} updatePage={updatePage} />
    </div>
  );
}
