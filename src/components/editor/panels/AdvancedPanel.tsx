/**
 * @file AdvancedPanel.tsx
 * @description Advanced tab panel (admin-only): SEO, GitHub, Cookie consent, Export placeholder.
 */

import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Globe, GitBranch, Download, Cookie } from "lucide-react";
import { SEOPanel } from "./SEOPanel";
import type { Page } from "@/types";

interface AdvancedPanelProps {
  page: Page;
  updatePage: (updates: Partial<Page>) => void;
}

export function AdvancedPanel({ page, updatePage }: AdvancedPanelProps) {
  return (
    <div className="space-y-2">
      <Accordion type="multiple" defaultValue={["seo"]} className="space-y-2">

        {/* SEO */}
        <AccordionItem value="seo" className="border rounded-lg px-3">
          <AccordionTrigger className="text-sm font-medium py-3 hover:no-underline">
            <span className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-muted-foreground" />
              SEO
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4">
            <SEOPanel page={page} updatePage={updatePage} />
          </AccordionContent>
        </AccordionItem>

        {/* GitHub */}
        <AccordionItem value="github" className="border rounded-lg px-3">
          <AccordionTrigger className="text-sm font-medium py-3 hover:no-underline">
            <span className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-muted-foreground" />
              GitHub
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4 space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="github-repo">Repository Name</Label>
              <Input
                id="github-repo"
                value={page.github_repo_name ?? ""}
                onChange={(e) => { updatePage({ github_repo_name: e.target.value }); }}
                placeholder="my-dance-website"
              />
              <p className="text-xs text-muted-foreground">
                The GitHub repository where your site will be published
              </p>
            </div>
          </AccordionContent>
        </AccordionItem>

        {/* Cookie Consent */}
        <AccordionItem value="cookie" className="border rounded-lg px-3">
          <AccordionTrigger className="text-sm font-medium py-3 hover:no-underline">
            <span className="flex items-center gap-2">
              <Cookie className="h-4 w-4 text-muted-foreground" />
              Cookie Consent
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label className="text-sm">Enable Cookie Banner</Label>
                <p className="text-xs text-muted-foreground">
                  Show a cookie consent notice to visitors
                </p>
              </div>
              <Switch
                checked={(page as Record<string, unknown>).cookie_consent_enabled === true}
                onCheckedChange={(checked) => {
                  updatePage({ cookie_consent_enabled: checked } as Partial<Page>);
                }}
              />
            </div>
          </AccordionContent>
        </AccordionItem>

        {/* Export */}
        <AccordionItem value="export" className="border rounded-lg px-3">
          <AccordionTrigger className="text-sm font-medium py-3 hover:no-underline">
            <span className="flex items-center gap-2">
              <Download className="h-4 w-4 text-muted-foreground" />
              Export
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4">
            <div className="rounded-lg border border-dashed p-4 text-center">
              <p className="text-sm text-muted-foreground">Export functionality coming in Phase 9</p>
            </div>
          </AccordionContent>
        </AccordionItem>

      </Accordion>
    </div>
  );
}
