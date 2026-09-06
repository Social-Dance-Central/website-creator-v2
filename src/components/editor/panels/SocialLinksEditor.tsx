/**
 * @file SocialLinksEditor.tsx
 * @description Add/remove social media links with platform selector and URL input.
 */

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Music,
  MessageCircle,
  Pin,
  AtSign,
  Plus,
  Trash2,
  Share2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { Page, SocialLink } from "@/types";
import type { EditorStoreApi } from "@/store";

interface SocialLinksEditorProps {
  page: Page;
  storeApi: EditorStoreApi;
  /** Hide the internal "Social Media Links" heading (used when embedded in a
   * PanelGroup, which supplies its own title). Default false keeps standalone use. */
  hideHeading?: boolean;
}

function platformIcon(platform: string) {
  switch (platform) {
    case "tiktok": return <Music className="h-4 w-4" />;
    case "threads": return <AtSign className="h-4 w-4" />;
    case "pinterest": return <Pin className="h-4 w-4" />;
    case "whatsapp": return <MessageCircle className="h-4 w-4" />;
    default: return <Share2 className="h-4 w-4" />;
  }
}

export function SocialLinksEditor({ page, storeApi, hideHeading = false }: SocialLinksEditorProps) {
  const links: SocialLink[] = page.social_links ?? [];

  const save = (updated: SocialLink[]) => {
    storeApi.getState().updatePage({ social_links: updated });
  };

  const addLink = () => {
    save([...links, { platform: "instagram", url: "" }]);
  };

  const updateLink = (index: number, field: keyof SocialLink, value: string) => {
    const updated = links.map((l, i) => i === index ? { ...l, [field]: value } : l);
    save(updated);
  };

  const removeLink = (index: number) => {
    save(links.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-4">
      <div className={cn("flex items-center", hideHeading ? "justify-end" : "justify-between")}>
        {!hideHeading && <Label className="text-sm font-medium">Social Media Links</Label>}
        <Button onClick={addLink} size="sm" variant="outline">
          <Plus className="h-4 w-4 mr-1" />
          Add Link
        </Button>
      </div>

      {links.length === 0 ? (
        <p className="text-sm text-muted-foreground italic">No social links yet. Click "Add Link" to create one.</p>
      ) : (
        <div className="space-y-3">
          {links.map((link, index) => (
            <div key={index} className="flex gap-2 items-end">
              <div className="flex-1 space-y-2">
                <Select
                  value={link.platform}
                  onValueChange={(v) => { updateLink(index, "platform", v ?? ""); }}
                >
                  <SelectTrigger aria-label={`Social link ${String(index + 1)} platform`}>
                    <div className="flex items-center gap-2">
                      {platformIcon(link.platform)}
                      <SelectValue />
                    </div>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="facebook">Facebook</SelectItem>
                    <SelectItem value="instagram">Instagram</SelectItem>
                    <SelectItem value="twitter">Twitter / X</SelectItem>
                    <SelectItem value="youtube">YouTube</SelectItem>
                    <SelectItem value="tiktok">TikTok</SelectItem>
                    <SelectItem value="linkedin">LinkedIn</SelectItem>
                    <SelectItem value="threads">Threads</SelectItem>
                    <SelectItem value="pinterest">Pinterest</SelectItem>
                    <SelectItem value="whatsapp">WhatsApp</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  value={link.url}
                  onChange={(e) => { updateLink(index, "url", e.target.value); }}
                  placeholder="https://..."
                  aria-label={`Social link ${String(index + 1)} URL`}
                />
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => { removeLink(index); }}
                className="text-destructive flex-shrink-0"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
