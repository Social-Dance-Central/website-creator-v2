import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, Facebook, Instagram, Twitter, Youtube, Music, Linkedin, MessageCircle, Pin, AtSign } from "lucide-react";

interface SocialLink {
  platform: string;
  url: string;
}

interface SocialLinksEditorProps {
  socialLinks: SocialLink[];
  onChange: (links: SocialLink[]) => void;
}

export const SocialLinksEditor = ({ socialLinks = [], onChange }: SocialLinksEditorProps) => {
  const addLink = () => {
    onChange([...socialLinks, { platform: "facebook", url: "" }]);
  };

  const updateLink = (index: number, field: keyof SocialLink, value: string) => {
    const updated = [...socialLinks];
    updated[index] = { ...updated[index], [field]: value };
    onChange(updated);
  };

  const removeLink = (index: number) => {
    onChange(socialLinks.filter((_, i) => i !== index));
  };

  const getIcon = (platform: string) => {
    switch (platform) {
      case "facebook": return <Facebook className="h-4 w-4" />;
      case "instagram": return <Instagram className="h-4 w-4" />;
      case "twitter": return <Twitter className="h-4 w-4" />;
      case "youtube": return <Youtube className="h-4 w-4" />;
      case "tiktok": return <Music className="h-4 w-4" />;
      case "linkedin": return <Linkedin className="h-4 w-4" />;
      case "threads": return <AtSign className="h-4 w-4" />;
      case "pinterest": return <Pin className="h-4 w-4" />;
      case "whatsapp": return <MessageCircle className="h-4 w-4" />;
      default: return null;
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Label>Social Media Links</Label>
        <Button onClick={addLink} size="sm" variant="outline">
          <Plus className="h-4 w-4 mr-2" />
          Add Link
        </Button>
      </div>

      {socialLinks.length === 0 ? (
        <p className="text-sm text-muted-foreground">No social links yet. Click "Add Link" to create one.</p>
      ) : (
        <div className="space-y-3">
          {socialLinks.map((link, index) => (
            <div key={index} className="flex gap-2 items-end">
              <div className="flex-1 space-y-2">
                <Select value={link.platform} onValueChange={(value) => updateLink(index, "platform", value)}>
                  <SelectTrigger>
                    <div className="flex items-center gap-2">
                      {getIcon(link.platform)}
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
                  onChange={(e) => updateLink(index, "url", e.target.value)}
                  placeholder="https://..."
                />
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => removeLink(index)}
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
};
