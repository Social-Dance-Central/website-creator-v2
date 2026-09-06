/**
 * @file LanguageEditor.tsx
 * @description Manage enabled languages and the default language. Renders a FLAT
 * body (the "Add language" control + language rows) for the Settings tab's
 * Languages group. The language-switcher appearance now lives in its own
 * PanelGroup (see SettingsPanel).
 */

import { useState } from "react";
import { Plus, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import type { Page } from "@/types";

interface LanguageEditorProps {
  page: Page;
  updatePage: (updates: Partial<Page>) => void;
}

export function LanguageEditor({ page, updatePage }: LanguageEditorProps) {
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
    toast.success("Language added", {
      description: `${getLanguageByCode(selectedNew)?.name ?? selectedNew} has been enabled.`,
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
    toast.success("Language removed", {
      description: `${getLanguageByCode(langCode)?.name ?? langCode} has been removed.`,
    });
  };

  const handleSetDefault = (langCode: string) => {
    updatePage({ default_language: langCode });
    toast.success("Default language changed", {
      description: `${getLanguageByCode(langCode)?.name ?? langCode} is now the default language.`,
    });
  };

  return (
    <>
      {/* Add language */}
      {isAddingLanguage ? (
        <div className="flex gap-2">
          <Select value={selectedNew} onValueChange={(v) => { setSelectedNew(v ?? ""); }}>
            <SelectTrigger className="h-9 flex-1">
              <SelectValue placeholder="Select language" />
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
      ) : (
        <Button
          variant="outline"
          className="w-full gap-2"
          onClick={() => { setIsAddingLanguage(true); }}
          disabled={availableToAdd.length === 0}
        >
          <Plus className="h-4 w-4" />
          Add Language
        </Button>
      )}

      {/* Language list */}
      <div className="flex flex-col gap-1.5">
        {enabledLanguages.map((langCode) => {
          const lang = getLanguageByCode(langCode);
          const isDefault = langCode === defaultLanguage;
          return (
            <div
              key={langCode}
              className="flex items-center justify-between gap-2 rounded-chrome-sm border border-chrome-line bg-chrome-surface-2 px-3 py-2"
            >
              <div className="flex items-center gap-2.5">
                <LanguageFlag language={lang} className="text-xl" />
                <div>
                  <p className="text-[12.5px] font-semibold text-chrome-ink">{lang?.name}</p>
                  {isDefault && (
                    <p className="text-[11px] text-chrome-ink-3">Default language</p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {isDefault ? (
                  <Badge variant="secondary">Default</Badge>
                ) : (
                  <>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-[11px]"
                      onClick={() => { handleSetDefault(langCode); }}
                    >
                      Set default
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger render={
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove ${lang?.name ?? langCode}`}
                          className="h-7 w-7 text-chrome-danger hover:text-chrome-danger"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      } />
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Remove {lang?.name}?</AlertDialogTitle>
                          <AlertDialogDescription>
                            This will delete all translations for this language. This action cannot be undone.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => { handleRemove(langCode); }}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                          >
                            Remove
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
