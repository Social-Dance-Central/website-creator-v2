/**
 * @file LanguageEditor.tsx
 * @description Manage enabled languages, default language, and language switcher appearance.
 */

import { useState } from "react";
import { Globe, Plus, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { LanguageSwitcherAppearance } from "./LanguageSwitcherAppearance";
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
  };

  const handleSetDefault = (langCode: string) => {
    updatePage({ default_language: langCode });
  };

  return (
    <div className="space-y-5">
      <h4 className="font-medium text-sm flex items-center gap-2">
        <Globe className="h-4 w-4 text-muted-foreground" />
        Manage Languages
      </h4>

      {/* Add language */}
      {isAddingLanguage ? (
        <div className="flex gap-2">
          <Select value={selectedNew} onValueChange={setSelectedNew}>
            <SelectTrigger className="flex-1">
              <SelectValue placeholder="Select language" />
            </SelectTrigger>
            <SelectContent>
              {availableToAdd.map((lang) => (
                <SelectItem key={lang.code} value={lang.code}>
                  <span className="flex items-center gap-2">
                    <LanguageFlag language={lang} />
                    <span>{lang.name}</span>
                    <span className="text-muted-foreground text-xs">({lang.nativeName})</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="icon" onClick={handleAdd} disabled={!selectedNew}>
            <Check className="h-4 w-4" />
          </Button>
          <Button size="icon" variant="ghost" onClick={() => { setIsAddingLanguage(false); }}>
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
      <div className="space-y-2">
        {enabledLanguages.map((langCode) => {
          const lang = getLanguageByCode(langCode);
          const isDefault = langCode === defaultLanguage;
          return (
            <div
              key={langCode}
              className="flex items-center justify-between p-3 bg-card rounded-lg border"
            >
              <div className="flex items-center gap-3">
                <LanguageFlag language={lang} className="text-xl" />
                <div>
                  <p className="font-medium text-sm">{lang?.name}</p>
                  {isDefault && (
                    <p className="text-xs text-muted-foreground">Default language</p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {isDefault ? (
                  <Badge variant="secondary">Default</Badge>
                ) : (
                  <>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-xs h-7"
                      onClick={() => { handleSetDefault(langCode); }}
                    >
                      Set default
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive">
                          <X className="h-4 w-4" />
                        </Button>
                      </AlertDialogTrigger>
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

      {/* Language switcher appearance (shown when >1 language) */}
      {enabledLanguages.length > 1 && (
        <div className="border-t pt-4">
          <LanguageSwitcherAppearance page={page} updatePage={updatePage} />
        </div>
      )}
    </div>
  );
}
