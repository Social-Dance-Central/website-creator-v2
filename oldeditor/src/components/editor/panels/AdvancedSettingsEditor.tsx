import { ExportBackupSection } from "../ExportBackupSection";
import { DangerZoneSection } from "../DangerZoneSection";
import { MediaMigrationSection } from "../MediaMigrationSection";
import { Archive, AlertTriangle, CloudUpload, Palette } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { toast } from "sonner";
import type { Page, Section, SectionContent } from "@/types/page";

function applyThemeColorToHtml(html: string, themeColor: string): string {
  if (!html || !themeColor) return html;
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const nodesToWrap: Text[] = [];
  while (walker.nextNode()) {
    const textNode = walker.currentNode as Text;
    if (!textNode.textContent?.trim()) continue;
    let parent = textNode.parentElement;
    let hasColor = false;
    while (parent && parent !== doc.body) {
      if (parent.style.color) { hasColor = true; break; }
      parent = parent.parentElement;
    }
    if (!hasColor) nodesToWrap.push(textNode);
  }
  for (const textNode of nodesToWrap) {
    const span = doc.createElement('span');
    span.style.color = themeColor;
    textNode.parentNode?.insertBefore(span, textNode);
    span.appendChild(textNode);
  }
  return doc.body.innerHTML;
}

function applyThemeColorToSections(sections: Section[], themeColor: string): Section[] {
  return sections.map(section => {
    const content = { ...section.content } as SectionContent & Record<string, unknown>;
    if (typeof content.text === 'string') {
      content.text = applyThemeColorToHtml(content.text, themeColor);
    }
    if (Array.isArray(content.items)) {
      content.items = content.items.map((item: Record<string, unknown>) => ({
        ...item,
        ...(typeof item.content === 'string' ? { content: applyThemeColorToHtml(item.content, themeColor) } : {}),
      }));
    }
    if (Array.isArray(content.testimonials)) {
      content.testimonials = content.testimonials.map((t: Record<string, unknown>) => ({
        ...t,
        ...(typeof t.content === 'string' ? { content: applyThemeColorToHtml(t.content, themeColor) } : {}),
      }));
    }
    if (Array.isArray(content.highlights)) {
      content.highlights = content.highlights.map((h: Record<string, unknown>) => ({
        ...h,
        ...(typeof h.text === 'string' ? { text: applyThemeColorToHtml(h.text, themeColor) } : {}),
      }));
    }
    if (Array.isArray(content.tiers)) {
      content.tiers = content.tiers.map((t: Record<string, unknown>) => ({
        ...t,
        ...(typeof t.description === 'string' ? { description: applyThemeColorToHtml(t.description, themeColor) } : {}),
      }));
    }
    return { ...section, content };
  });
}

interface AdvancedSettingsEditorProps {
  page: Page;
  setPage: (page: Page) => void;
}

export const AdvancedSettingsEditor = ({ page, setPage }: AdvancedSettingsEditorProps) => {
  const themeColor = page.color_text || '#1F2937';

  const handleApplyThemeColors = () => {
    const updatedSections = applyThemeColorToSections(page.sections || [], themeColor);
    setPage({ ...page, sections: updatedSections });
    toast.success('Theme color applied to all uncolored text');
  };

  return (
    <div className="space-y-6">
      {/* Color Maintenance */}
      <div>
        <h3 className="font-heading font-semibold text-lg mb-4 flex items-center gap-2">
          <Palette className="h-5 w-5" />
          Color Maintenance
        </h3>
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            Apply the current theme text color to all uncolored text across all sections. Custom colors will be preserved.
          </p>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" size="sm" className="w-full">
                Apply Theme Color to All Text
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Apply theme color to all text?</AlertDialogTitle>
                <AlertDialogDescription>
                  This will set the current theme text color ({themeColor}) on all text that doesn't have a custom color. Custom-colored text will not be changed.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={handleApplyThemeColors}>
                  Apply
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      {/* Export & Backup */}
      <div>
        <h3 className="font-heading font-semibold text-lg mb-4 flex items-center gap-2">
          <Archive className="h-5 w-5" />
          Export & Backup
        </h3>
        <ExportBackupSection page={page} />
      </div>

      {/* Media Storage */}
      <div>
        <h3 className="font-heading font-semibold text-lg mb-4 flex items-center gap-2">
          <CloudUpload className="h-5 w-5" />
          Media Storage
        </h3>
        <MediaMigrationSection page={page} setPage={setPage} />
      </div>

      {/* Danger Zone */}
      <div>
        <h3 className="font-heading font-semibold text-lg mb-4 flex items-center gap-2 text-destructive">
          <AlertTriangle className="h-5 w-5" />
          Danger Zone
        </h3>
        <DangerZoneSection page={page} setPage={setPage} />
      </div>
    </div>
  );
};
