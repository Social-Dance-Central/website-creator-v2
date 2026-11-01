/**
 * @file LanguageEditor.tsx
 * @description Manage enabled languages and the default language. Renders a FLAT
 * body (the "Add language" control + language rows) for the Settings tab's
 * Languages group. The language-switcher appearance now lives in its own
 * PanelGroup (see SettingsPanel).
 */

import { useState } from "react";
import { Check, X, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ChromeItemList, type ChromeItemRenderResult } from "@/components/editor/shared/ChromeItemList";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { SUPPORTED_LANGUAGES, getLanguageByCode } from "@/lib/public/languages";
import { LanguageFlag } from "@/lib/public/LanguageFlag";
import { useTranslation } from "react-i18next";
import type { Page } from "@/types";
import { PanelNote } from "@/components/editor/shared/PanelNote";

interface LanguageEditorProps {
  page: Page;
  updatePage: (updates: Partial<Page>) => void;
}

export function LanguageEditor({ page, updatePage }: LanguageEditorProps) {
  const { t } = useTranslation("editor");
  const { currentLanguage, setLanguage } = useEditorLanguage();
  const [isAddingLanguage, setIsAddingLanguage] = useState(false);
  const [selectedNew, setSelectedNew] = useState("");

  const defaultLanguage = page.default_language ?? "en";
  const enabledLanguages = page.enabled_languages ?? ["en"];

  const availableToAdd = SUPPORTED_LANGUAGES.filter(
    (lang) => !enabledLanguages.includes(lang.code),
  );

  const handleAdd = () => {
    if (!selectedNew) return;
    updatePage({ enabled_languages: [...enabledLanguages, selectedNew] });
    toast.success(t("Language added"), {
      description: t("{{name}} has been enabled.", {
        name: getLanguageByCode(selectedNew)?.name ?? selectedNew,
      }),
    });
    setSelectedNew("");
    setIsAddingLanguage(false);
  };

  const handleRemove = (langCode: string) => {
    if (langCode === defaultLanguage) return;
    const next = enabledLanguages.filter((l) => l !== langCode);
    const newTranslations = Object.fromEntries(
      Object.entries(page.translations ?? {}).filter(([key]) => key !== langCode),
    );
    updatePage({ enabled_languages: next, translations: newTranslations });
    if (currentLanguage === langCode) {
      setLanguage(defaultLanguage);
    }
    toast.success(t("Language removed"), {
      description: t("{{name}} has been removed.", {
        name: getLanguageByCode(langCode)?.name ?? langCode,
      }),
    });
  };

  const handleSetDefault = (langCode: string) => {
    updatePage({ default_language: langCode });
    toast.success(t("Default language changed"), {
      description: t("{{name}} is now the default language.", {
        name: getLanguageByCode(langCode)?.name ?? langCode,
      }),
    });
  };

  // One language row for the shared ChromeItemList — same framing as the link
  // lists (flag tile · name · red action). Removal keeps its confirm dialog (it
  // deletes translations), so the built-in immediate bin is off (deletable:false)
  // and the row renders its own confirm-delete; the default language shows a badge
  // and has no remove control.
  const renderLangItem = (langCode: string): ChromeItemRenderResult => {
    const lang = getLanguageByCode(langCode);
    const isDefault = langCode === defaultLanguage;
    return {
      icon: <LanguageFlag language={lang} />,
      label: lang?.name ?? langCode,
      deletable: false,
      onDelete: () => { /* handled by the in-row confirm dialog */ },
      control: null,
      name: (
        <div className="flex w-full items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-[12.5px] font-semibold text-chrome-ink">{lang?.name}</p>
            {isDefault && <PanelNote>{t("Default language")}</PanelNote>}
          </div>
          {isDefault ? (
            <Badge variant="secondary">{t("Default")}</Badge>
          ) : (
            <div className="flex shrink-0 items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-[11px]"
                onClick={() => { handleSetDefault(langCode); }}
              >
                {t("Set default")}
              </Button>
              <AlertDialog>
                <AlertDialogTrigger render={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t("Remove {{name}}", { name: lang?.name ?? langCode })}
                    className="size-7 text-chrome-danger hover:bg-chrome-danger-bg hover:text-chrome-danger"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                } />
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t("Remove {{name}}?", { name: lang?.name ?? "" })}</AlertDialogTitle>
                    <AlertDialogDescription>
                      {t("This will delete all translations for this language. This action cannot be undone.")}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{t("Cancel")}</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => { handleRemove(langCode); }}
                      className="bg-chrome-danger text-white hover:bg-chrome-danger/90"
                    >
                      {t("Remove")}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          )}
        </div>
      ),
    };
  };

  return (
    <div className="space-y-2">
      {/* Add-language picker (inline) — opened by the list's Add button below. */}
      {isAddingLanguage && (
        <div className="flex gap-2">
          <Select value={selectedNew} onValueChange={(v) => { setSelectedNew(v ?? ""); }}>
            <SelectTrigger className="flex-1">
              <SelectValue placeholder={t("Select language")} />
            </SelectTrigger>
            <SelectContent>
              {availableToAdd.map((lang) => (
                <SelectItem key={lang.code} value={lang.code}>
                  <span className="flex items-center gap-2">
                    <LanguageFlag language={lang} />
                    <span>{lang.name}</span>
                    <span className="text-chrome-ink-3 text-xs">({lang.nativeName})</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="icon" className="h-9 w-9" onClick={handleAdd} disabled={!selectedNew}>
            <Check className="h-4 w-4" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-9 w-9"
            onClick={() => { setIsAddingLanguage(false); }}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}

      <ChromeItemList
        items={enabledLanguages}
        getKey={(code) => code}
        renderItem={renderLangItem}
        onAdd={() => { setIsAddingLanguage(true); }}
        addLabel={t("Add language")}
        emptyLabel={t("No languages")}
        reorderable={false}
        canAdd={!isAddingLanguage && availableToAdd.length > 0}
      />
    </div>
  );
}
