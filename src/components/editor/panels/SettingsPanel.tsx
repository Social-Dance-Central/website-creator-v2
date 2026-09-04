/**
 * @file SettingsPanel.tsx
 * @description Settings tab — footer information, footer branding, language
 * management and switcher appearance.
 */

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { BadgeCheck } from "lucide-react";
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

      <Accordion multiple className="space-y-2">
        <AccordionItem value="branding" className="border rounded-lg px-3">
          <AccordionTrigger className="text-sm font-medium py-3 hover:no-underline">
            <span className="flex items-center gap-2">
              <BadgeCheck className="h-4 w-4 text-muted-foreground" />
              Branding
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4">
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div className="space-y-0.5 pr-3">
                <Label htmlFor="show_footer_branding" className="cursor-pointer">Show "Powered by Social Dance Central"</Label>
                <p className="text-xs text-muted-foreground">Display the Social Dance Central badge in the footer.</p>
              </div>
              <Switch
                id="show_footer_branding"
                checked={page.show_footer_branding !== false}
                onCheckedChange={(v) => { updatePage({ show_footer_branding: v }); }}
              />
            </div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>

      <LanguageEditor page={page} updatePage={updatePage} />
    </div>
  );
}
