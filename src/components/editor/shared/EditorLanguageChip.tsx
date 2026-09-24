/**
 * @file EditorLanguageChip.tsx
 * @description The editing-language control as a compact two-state chip that lives
 * in a <PanelList> toolbar row (search · language · collapse-all), on the four
 * translatable tabs (Personalise / Pages / Sections / Blog). It replaces the old
 * full-width "Editing in …" banner + inline LanguageSelectorInline block (board
 * 30a "the filter row" — the indicator sits in the same glance as the fields it
 * governs, and adds no new horizontal band).
 *
 * Two states:
 *   • default language  — quiet secondary chip: flag + UPPERCASE code (e.g. 🇬🇧 EN).
 *   • a translation live — accent-tinted chip that widens to the native name
 *     (🇩🇪 Deutsch), so the non-default state is impossible to miss.
 * The caret opens a menu to switch language and, while translating, to seed the
 * translation from the default ("Copy from …"). Renders nothing when the page has
 * a single language (nothing to switch). Chrome-only tokens on the trigger (it sits
 * inside [data-editor]); the menu uses the shared dropdown primitive.
 */

import { useTranslation } from "react-i18next";
import { ChevronDown, Check, Copy } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { getLanguageByCode } from "@/lib/public/languages";
import { LanguageFlag } from "@/lib/public/LanguageFlag";
import { cn } from "@/lib/utils";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface EditorLanguageChipProps {
  page: Page;
  storeApi: EditorStoreApi;
}

export function EditorLanguageChip({ page, storeApi }: EditorLanguageChipProps) {
  const { t } = useTranslation("editor");
  const { currentLanguage, setLanguage, isDefaultLanguage, copyFromDefault } =
    useEditorLanguage();

  const enabledLanguages = page.enabled_languages ?? ["en"];
  const defaultLanguage = page.default_language ?? "en";

  // One language → nothing to switch between; the chip is silent.
  if (enabledLanguages.length <= 1) return null;

  const currentLang = getLanguageByCode(currentLanguage);
  if (!currentLang) return null;
  const defaultLang = getLanguageByCode(defaultLanguage);

  const handleCopyFromDefault = () => {
    // Seed from the LIVE page: `page` is a render snapshot and `translations` is
    // written back whole, so deriving it from the snapshot would revert every
    // edit made since this render (C8).
    storeApi.getState().updatePage((live) => ({
      translations: copyFromDefault(live).translations,
    }));
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            title={t("Editing in {{name}}", { name: currentLang.nativeName })}
            aria-label={
              isDefaultLanguage
                ? t("Editing language: {{name}} (default)", { name: currentLang.nativeName })
                : t("Editing language: {{name}} (translation)", { name: currentLang.nativeName })
            }
            className={cn(
              "flex h-9 shrink-0 items-center gap-1.5 rounded-chrome-sm border px-2.5 outline-none focus-visible:ring-3 focus-visible:ring-chrome-ring",
              isDefaultLanguage
                ? "border-chrome-secondary-line bg-chrome-secondary text-chrome-ink-2 hover:bg-chrome-secondary-hover"
                : "border-chrome-accent/30 bg-chrome-accent/10 text-chrome-accent hover:bg-chrome-accent/15",
            )}
          >
            <LanguageFlag language={currentLang} className="text-base leading-none" />
            <span className="text-[12.5px] font-semibold leading-none">
              {isDefaultLanguage ? currentLanguage.toUpperCase() : currentLang.nativeName}
            </span>
            <ChevronDown aria-hidden className="size-3.5 shrink-0 opacity-70" />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="min-w-52">
        {enabledLanguages.map((code) => {
          const lang = getLanguageByCode(code);
          if (!lang) return null;
          return (
            <DropdownMenuItem
              key={code}
              onClick={() => { setLanguage(code); }}
              className="gap-2"
            >
              <Check
                className={
                  code === currentLanguage
                    ? "size-4 shrink-0 opacity-100"
                    : "size-4 shrink-0 opacity-0"
                }
              />
              <LanguageFlag language={lang} className="text-base leading-none" />
              <span className="whitespace-nowrap">{lang.nativeName}</span>
              {code === defaultLanguage && (
                <span className="ml-auto text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {t("Default")}
                </span>
              )}
            </DropdownMenuItem>
          );
        })}
        {!isDefaultLanguage && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleCopyFromDefault} className="gap-2">
              <Copy className="size-4 shrink-0" />
              <span>{t("Copy from {{name}}", { name: defaultLang?.nativeName ?? defaultLanguage })}</span>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
