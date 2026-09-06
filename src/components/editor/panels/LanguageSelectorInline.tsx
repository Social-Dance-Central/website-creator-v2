/**
 * @file LanguageSelectorInline.tsx
 * @description Inline editing-language selector for the Personalise tab. Sources the
 * active language from EditorLanguageContext (single source of truth) and offers
 * a "Copy from default" shortcut to seed a new translation. Ported from v1.
 */

import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { getLanguageByCode } from "@/lib/public/languages";
import { LanguageFlag } from "@/lib/public/LanguageFlag";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface LanguageSelectorInlineProps {
  page: Page;
  storeApi: EditorStoreApi;
}

export function LanguageSelectorInline({ page, storeApi }: LanguageSelectorInlineProps) {
  const { currentLanguage, setLanguage, isDefaultLanguage, copyFromDefault } =
    useEditorLanguage();

  const enabledLanguages = page.enabled_languages ?? ["en"];
  const defaultLanguage = page.default_language ?? "en";

  // Only one language → nothing to switch between.
  if (enabledLanguages.length <= 1) return null;

  const handleCopyFromDefault = () => {
    const updatedPage = copyFromDefault(page);
    storeApi.getState().updatePage({ translations: updatedPage.translations });
  };

  return (
    <div className="space-y-3">
      {/* Language selector buttons */}
      <div>
        <p className="text-xs font-medium text-muted-foreground mb-2">Editing Language</p>
        <div className="flex flex-wrap gap-2">
          {enabledLanguages.map((langCode) => {
            const lang = getLanguageByCode(langCode);
            if (!lang) return null;

            const isSelected = currentLanguage === langCode;
            const isDefault = langCode === defaultLanguage;

            return (
              <button
                key={langCode}
                onClick={() => { setLanguage(langCode); }}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg border transition-all ${
                  isSelected
                    ? "border-primary bg-chrome-accent/10 ring-1 ring-primary/30"
                    : "border-border hover:border-primary/50 hover:bg-muted/50"
                }`}
              >
                <LanguageFlag language={lang} className="text-lg" />
                <div className="text-left">
                  <p className={`text-sm font-medium ${isSelected ? "text-chrome-accent" : ""}`}>
                    {lang.nativeName}
                  </p>
                  {isDefault && (
                    <p className="text-[10px] text-muted-foreground">Default</p>
                  )}
                </div>
                {isSelected && (
                  <Badge variant="secondary" className="ml-1 text-[10px] px-1.5">
                    Active
                  </Badge>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Copy from default — only when editing a non-default language */}
      {!isDefaultLanguage && (
        <div className="flex items-center justify-between p-3 rounded-lg bg-muted/50 border border-dashed border-border">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">
              Copy from {getLanguageByCode(defaultLanguage)?.nativeName ?? defaultLanguage}
            </p>
            <p className="text-xs text-muted-foreground">
              Copy all content to start translating
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleCopyFromDefault}
            className="gap-1.5"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy
          </Button>
        </div>
      )}
    </div>
  );
}
