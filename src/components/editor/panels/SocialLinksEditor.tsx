/**
 * @file SocialLinksEditor.tsx
 * @description Add/remove/reorder social media links with a platform selector and
 * URL input, rendered through the shared ChromeItemList control.
 */

import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { PanelFieldLabel } from "@/components/editor/shared/PanelGroup";
import { Music, MessageCircle, Pin, AtSign, Mail, Share2 } from "lucide-react";
import { useTranslation } from "react-i18next";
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
    case "tiktok": return <Music />;
    case "threads": return <AtSign />;
    case "pinterest": return <Pin />;
    case "whatsapp": return <MessageCircle />;
    case "email": return <Mail />;
    default: return <Share2 />;
  }
}

export function SocialLinksEditor({ page, storeApi, hideHeading = false }: SocialLinksEditorProps) {
  const { t } = useTranslation("editor");
  const links: SocialLink[] = page.social_links ?? [];

  const save = (updated: SocialLink[]) => {
    storeApi.getState().updatePage({ social_links: updated });
  };

  const addLink = () => {
    save([...links, { id: crypto.randomUUID(), platform: "instagram", url: "" }]);
  };

  const updateLink = (index: number, field: keyof SocialLink, value: string) => {
    const updated = links.map((l, i) => i === index ? { ...l, [field]: value } : l);
    save(updated);
  };

  const removeLink = (index: number) => {
    save(links.filter((_, i) => i !== index));
  };

  const reorder = (from: number, to: number) => {
    const updated = [...links];
    const [moved] = updated.splice(from, 1);
    if (moved) updated.splice(to, 0, moved);
    save(updated);
  };

  return (
    <div className="space-y-3">
      {!hideHeading && <PanelFieldLabel>{t("Social Media Links")}</PanelFieldLabel>}

      <ChromeItemList
        items={links}
        getKey={(_, i) => String(i)}
        onReorder={reorder}
        onAdd={addLink}
        addLabel={t("Add link")}
        emptyLabel={t("No social links yet")}
        renderItem={(link, index) => ({
          icon: platformIcon(link.platform),
          label: link.platform,
          onDelete: () => { removeLink(index); },
          name: (
            <Select
              value={link.platform}
              onValueChange={(v) => { updateLink(index, "platform", v ?? ""); }}
            >
              <SelectTrigger
                aria-label={t("Social link {{n}} platform", { n: index + 1 })}
                className="h-auto w-auto gap-1 border-0 bg-transparent p-0 text-[13px] font-semibold text-chrome-ink shadow-none hover:text-chrome-accent focus-visible:ring-2 focus-visible:ring-chrome-ring data-[size=default]:h-auto"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="facebook">{t("Facebook")}</SelectItem>
                <SelectItem value="instagram">{t("Instagram")}</SelectItem>
                <SelectItem value="twitter">{t("Twitter / X")}</SelectItem>
                <SelectItem value="youtube">{t("YouTube")}</SelectItem>
                <SelectItem value="tiktok">{t("TikTok")}</SelectItem>
                <SelectItem value="linkedin">{t("LinkedIn")}</SelectItem>
                <SelectItem value="threads">{t("Threads")}</SelectItem>
                <SelectItem value="pinterest">{t("Pinterest")}</SelectItem>
                <SelectItem value="whatsapp">{t("WhatsApp")}</SelectItem>
                <SelectItem value="email">{t("Email")}</SelectItem>
              </SelectContent>
            </Select>
          ),
          control: (
            <Input
              value={link.url}
              onChange={(e) => { updateLink(index, "url", e.target.value); }}
              placeholder={link.platform === "email" ? "name@example.com" : "https://..."}
              aria-label={t("Social link {{n}} URL", { n: index + 1 })}
              className="h-[30px]"
            />
          ),
        })}
      />
    </div>
  );
}
