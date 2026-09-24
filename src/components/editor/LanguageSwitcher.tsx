/**
 * @file LanguageSwitcher.tsx
 * @description Editor-chrome language picker (the TOOL's UI language). Lives in
 * the toolbar next to the light/dark toggle — both are per-user chrome
 * preferences persisted in localStorage. Offers only the locales the editor is
 * actually translated into (EDITOR_LOCALES); labels use each language's own
 * nativeName so the list reads the same regardless of the active locale.
 */
import { Languages } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { useEditorLocaleStore } from "@/store/editor-locale";
import { EDITOR_LOCALES, editorLocaleLanguage } from "@/i18n/config";

export function LanguageSwitcher() {
  const { t } = useTranslation("editor");
  const locale = useEditorLocaleStore((s) => s.locale);
  const setLocale = useEditorLocaleStore((s) => s.setLocale);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            aria-label={t("Editor language")}
            className="h-8 sm:h-9 px-2 text-chrome-ink-3"
          />
        }
      >
        <Languages className="h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t("Editor language")}</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={locale} onValueChange={setLocale}>
          {EDITOR_LOCALES.map((code) => {
            const lang = editorLocaleLanguage(code);
            return (
              <DropdownMenuRadioItem key={code} value={code}>
                <span className="mr-2" aria-hidden>
                  {lang.flag}
                </span>
                {lang.nativeName}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
