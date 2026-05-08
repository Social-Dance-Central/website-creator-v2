import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { getLanguageByCode } from "@/lib/public/languages";
import { LanguageFlag } from "@/lib/public/LanguageFlag";
import type { Page } from "@/types/page";

interface LanguageSelectorInlineProps {
  page: Page;
  setPage: (page: Page) => void;
}

export const LanguageSelectorInline = ({ page, setPage }: LanguageSelectorInlineProps) => {
  const { 
    currentLanguage, 
    setCurrentLanguage, 
    isDefaultLanguage,
    copyFromDefault 
  } = useEditorLanguage();

  const enabledLanguages = page?.enabled_languages || ["en"];
  const defaultLanguage = page?.default_language || "en";

  const handleCopyFromDefault = () => {
    const updatedPage = copyFromDefault(page);
    setPage(updatedPage);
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
                onClick={() => setCurrentLanguage(langCode)}
                className={`
                  flex items-center gap-2 px-3 py-2 rounded-lg border transition-all
                  ${isSelected 
                    ? "border-primary bg-primary/10 ring-1 ring-primary/30" 
                    : "border-border hover:border-primary/50 hover:bg-muted/50"
                  }
                `}
              >
                <LanguageFlag language={lang} className="text-lg" />
                <div className="text-left">
                  <p className={`text-sm font-medium ${isSelected ? "text-primary" : ""}`}>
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

      {/* Copy from default button - only show when editing non-default language */}
      {!isDefaultLanguage && (
        <div className="flex items-center justify-between p-3 rounded-lg bg-muted/50 border border-dashed border-border">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">Copy from {getLanguageByCode(defaultLanguage)?.nativeName}</p>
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
};
