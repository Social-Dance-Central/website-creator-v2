/**
 * @file EditorSidebar.tsx
 * @description Editor sidebar with 6 tabs. Panel contents are placeholders
 * (Phase 8 will implement them). Reads active tab from useUIStore.
 */

import { useRef, useEffect } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { useUIStore } from "@/store";
import { useAuthStore } from "@/store";
import { getLanguageByCode } from "@/lib/public/languages";
import { LanguageFlag } from "@/lib/public/LanguageFlag";
import type { Page } from "@/types";

interface EditorSidebarProps {
  page: Page | null;
  /** When set, switches to Sections tab and scrolls to the section card */
  focusSectionId?: string | null;
  /** Callback after focus has been handled */
  onFocusHandled?: () => void;
  /** Current editor language (for language indicator bar) */
  editorLanguage?: string;
}

const TABS = [
  { value: "content", label: "Content" },
  { value: "sections", label: "Sections" },
  { value: "blog", label: "Blog" },
  { value: "design", label: "Design" },
  { value: "settings", label: "Settings" },
] as const;

function PlaceholderPanel({ name }: { name: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center gap-3">
      <p className="text-muted-foreground font-medium">{name} panel</p>
      <p className="text-xs text-muted-foreground/60">
        Coming in Phase 8
      </p>
    </div>
  );
}

export function EditorSidebar({
  page,
  focusSectionId,
  onFocusHandled,
  editorLanguage,
}: EditorSidebarProps) {
  const { activeTab, setActiveTab } = useUIStore();
  const { isAdmin } = useAuthStore();
  const viewportRef = useRef<HTMLDivElement>(null);

  const defaultLanguage = page?.default_language ?? "en";
  const isNonDefaultLanguage =
    editorLanguage != null && editorLanguage !== defaultLanguage;
  const currentLang = editorLanguage
    ? getLanguageByCode(editorLanguage)
    : undefined;

  // Handle focus request: switch to Sections tab and scroll to the section card
  useEffect(() => {
    if (focusSectionId == null) return;

    setActiveTab("sections");

    /* v8 ignore start */
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const card = viewportRef.current?.querySelector(
          `[data-section-id="${focusSectionId}"]`,
        );
        if (card) {
          card.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        onFocusHandled?.();
      });
    });
    /* v8 ignore end */
  }, [focusSectionId, onFocusHandled, setActiveTab]);

  return (
    <div className="w-full h-full border-r bg-card flex flex-col min-w-0 max-w-full overflow-x-hidden">
      {/* Language indicator bar */}
      {isNonDefaultLanguage && currentLang && (
        <div className="shrink-0 px-4 py-2 bg-primary/10 border-b flex items-center justify-between">
          <span className="text-sm flex items-center gap-2">
            <LanguageFlag language={currentLang} className="text-lg" />
            <span>
              Editing in <strong>{currentLang.nativeName}</strong>
            </span>
          </span>
          <Badge variant="outline" className="text-xs">
            Translation
          </Badge>
        </div>
      )}

      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        className="flex-1 flex flex-col min-h-0"
      >
        {/* Tab list — horizontally scrollable for narrow sidebars */}
        <div className="shrink-0 border-b">
          <div className="w-full overflow-x-auto overflow-y-hidden">
            <TabsList className="w-max min-w-full justify-start rounded-none bg-transparent p-0">
              {TABS.map((tab) => (
                <TabsTrigger
                  key={tab.value}
                  value={tab.value}
                  className="rounded-none data-[state=active]:border-b-2 data-[state=active]:border-primary px-3 py-3 text-xs sm:text-sm"
                >
                  {tab.label}
                </TabsTrigger>
              ))}
              {isAdmin && (
                <TabsTrigger
                  value="advanced"
                  className="rounded-none data-[state=active]:border-b-2 data-[state=active]:border-primary px-3 py-3 text-xs sm:text-sm"
                >
                  Advanced
                </TabsTrigger>
              )}
            </TabsList>
          </div>
        </div>

        <ScrollArea className="flex-1 h-0" viewportRef={viewportRef}>
          <TabsContent value="content" className="m-0 p-4 sm:p-6">
            <PlaceholderPanel name="Content" />
          </TabsContent>
          <TabsContent value="sections" className="m-0 p-4 sm:p-6">
            <PlaceholderPanel name="Sections" />
          </TabsContent>
          <TabsContent value="blog" className="m-0 p-4 sm:p-6">
            <PlaceholderPanel name="Blog" />
          </TabsContent>
          <TabsContent value="design" className="m-0 p-4 sm:p-6">
            <PlaceholderPanel name="Design" />
          </TabsContent>
          <TabsContent value="settings" className="m-0 p-4 sm:p-6">
            <PlaceholderPanel name="Settings" />
          </TabsContent>
          {isAdmin && (
            <TabsContent value="advanced" className="m-0 p-4 sm:p-6">
              <PlaceholderPanel name="Advanced" />
            </TabsContent>
          )}
        </ScrollArea>
      </Tabs>
    </div>
  );
}
