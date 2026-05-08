import { useState } from "react";
import { Globe, Plus, Check, X, ChevronDown } from "lucide-react";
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
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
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
import { useToast } from "@/hooks/public/use-toast";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { SUPPORTED_LANGUAGES, getLanguageByCode } from "@/lib/public/languages";
import { LanguageFlag } from "@/lib/public/LanguageFlag";
import { LanguageSwitcherAppearance } from "./LanguageSwitcherAppearance";
import type { Page } from "@/types/page";

interface LanguageEditorProps {
  page: Page;
  setPage: (page: Page) => void;
}

export const LanguageEditor = ({ page, setPage }: LanguageEditorProps) => {
  const { toast } = useToast();
  const { currentLanguage, setCurrentLanguage, isDefaultLanguage: _isDefaultLanguage, copyFromDefault } = useEditorLanguage();
  const [isAddingLanguage, setIsAddingLanguage] = useState(false);
  const [selectedNewLanguage, setSelectedNewLanguage] = useState("");
  const [showLanguageSettings, setShowLanguageSettings] = useState(false);

  const defaultLanguage = page?.default_language || "en";
  const enabledLanguages = page?.enabled_languages || ["en"];

  const availableToAdd = SUPPORTED_LANGUAGES.filter(
    (lang) => !enabledLanguages.includes(lang.code)
  );

  const handleAddLanguage = () => {
    if (!selectedNewLanguage) return;

    const newEnabledLanguages = [...enabledLanguages, selectedNewLanguage];
    setPage({
      ...page,
      enabled_languages: newEnabledLanguages,
    });

    toast({
      title: "Language added",
      description: `${getLanguageByCode(selectedNewLanguage)?.name} has been enabled.`,
    });

    setSelectedNewLanguage("");
    setIsAddingLanguage(false);
  };

  const handleRemoveLanguage = (langCode: string) => {
    /* v8 ignore next 7 -- defensive guard: UI prevents removing default language */
    if (langCode === defaultLanguage) {
      toast({
        title: "Cannot remove default language",
        description: "Change the default language first before removing this one.",
        variant: "destructive",
      });
      return;
    }

    const newEnabledLanguages = enabledLanguages.filter((l) => l !== langCode);
    
    // Also remove translations for this language
    const newTranslations = { ...(page.translations || {}) };
    delete newTranslations[langCode];

    setPage({
      ...page,
      enabled_languages: newEnabledLanguages,
      translations: newTranslations,
    });

    // Switch back to default if we removed current language
    if (currentLanguage === langCode) {
      setCurrentLanguage(defaultLanguage);
    }

    toast({
      title: "Language removed",
      description: `${getLanguageByCode(langCode)?.name} has been removed.`,
    });
  };

  const handleSetDefaultLanguage = (langCode: string) => {
    setPage({
      ...page,
      default_language: langCode,
    });

    toast({
      title: "Default language changed",
      description: `${getLanguageByCode(langCode)?.name} is now the default language.`,
    });
  };

  /* v8 ignore next 8 -- dead code: copy-from-default is handled by LanguageSelectorInline */
  const _handleCopyFromDefault = () => {
    const updatedPage = copyFromDefault(page);
    setPage(updatedPage);

    toast({
      title: "Content copied",
      description: `All content has been copied from ${getLanguageByCode(defaultLanguage)?.name} to ${getLanguageByCode(currentLanguage)?.name}.`,
    });
  };
  void _handleCopyFromDefault;


  return (
    <div className="space-y-4">

      {/* Language Management */}
      <Collapsible open={showLanguageSettings} onOpenChange={setShowLanguageSettings}>
        <CollapsibleTrigger asChild>
          <Button variant="ghost" className="w-full justify-between">
            <span className="flex items-center gap-2">
              <Globe className="h-4 w-4" />
              Manage Languages
            </span>
            <ChevronDown className={`h-4 w-4 transition-transform ${showLanguageSettings ? "rotate-180" : ""}`} />
          </Button>
        </CollapsibleTrigger>

        <CollapsibleContent className="space-y-4 pt-4">
          {/* Add New Language */}
          {isAddingLanguage ? (
            <div className="flex gap-2">
              <Select value={selectedNewLanguage} onValueChange={setSelectedNewLanguage}>
                <SelectTrigger className="flex-1">
                  <SelectValue placeholder="Select language" />
                </SelectTrigger>
                <SelectContent>
                  {availableToAdd.map((lang) => (
                    <SelectItem key={lang.code} value={lang.code}>
                      <span className="flex items-center gap-2">
                        <LanguageFlag language={lang} />
                        <span>{lang.name}</span>
                        <span className="text-muted-foreground">({lang.nativeName})</span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button size="icon" onClick={handleAddLanguage} disabled={!selectedNewLanguage}>
                <Check className="h-4 w-4" />
              </Button>
              <Button size="icon" variant="ghost" onClick={() => setIsAddingLanguage(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <Button
              variant="outline"
              onClick={() => setIsAddingLanguage(true)}
              className="w-full gap-2"
              disabled={availableToAdd.length === 0}
            >
              <Plus className="h-4 w-4" />
              Add Language
            </Button>
          )}

          {/* Language List */}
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
                    {!isDefault && (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleSetDefaultLanguage(langCode)}
                          className="text-xs"
                        >
                          Set as default
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive">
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
                                onClick={() => handleRemoveLanguage(langCode)}
                                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                              >
                                Remove
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </>
                    )}
                    {isDefault && (
                      <Badge variant="secondary">Default</Badge>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CollapsibleContent>
      </Collapsible>


      {/* Language Switcher Appearance */}
      <LanguageSwitcherAppearance page={page} setPage={setPage} />
    </div>
  );
};
