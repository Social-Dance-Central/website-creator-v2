import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { SocialLinksEditor } from "./SocialLinksEditor";
import { FooterLinksEditor } from "./FooterLinksEditor";
import { CTAEditor } from "./CTAEditor";
import { Separator } from "@/components/ui/separator";
import { MousePointerClick } from "lucide-react";
import type { Page } from "@/types/page";

interface SettingsEditorProps {
  page: Page;
  setPage: (page: Page) => void;
}

export const SettingsEditor = ({ page, setPage }: SettingsEditorProps) => {
  const updatePage = (field: string, value: unknown) => {
    setPage({ ...page, [field]: value });
  };

  return (
    <div className="space-y-6">

      <div>
        <h3 className="font-heading font-semibold text-lg mb-4">Footer Information</h3>
        <Card className="p-4 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="business_name">Business Name</Label>
            <Input
              id="business_name"
              value={page?.business_name || ""}
              onChange={(e) => updatePage("business_name", e.target.value)}
              placeholder="Your Dance Studio"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="business_description">Description</Label>
            <Textarea
              id="business_description"
              value={page?.business_description || ""}
              onChange={(e) => updatePage("business_description", e.target.value)}
              placeholder="A brief description of your business"
              rows={3}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="business_address">Address</Label>
            <Input
              id="business_address"
              value={page?.business_address || ""}
              onChange={(e) => updatePage("business_address", e.target.value)}
              placeholder="123 Dance Street, City, Country"
            />
          </div>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="business_email">Email</Label>
              <Input
                id="business_email"
                type="email"
                value={page?.business_email || ""}
                onChange={(e) => updatePage("business_email", e.target.value)}
                placeholder="hello@example.com"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="business_phone">Phone</Label>
              <Input
                id="business_phone"
                type="tel"
                value={page?.business_phone || ""}
                onChange={(e) => updatePage("business_phone", e.target.value)}
                placeholder="+1 234 567 8900"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="business_website">Website</Label>
            <Input
              id="business_website"
              type="url"
              value={page?.business_website || ""}
              onChange={(e) => updatePage("business_website", e.target.value)}
              placeholder="https://example.com"
            />
          </div>

          <Separator className="my-4" />

          <FooterLinksEditor
            footerLinks={page?.footer_links || []}
            sections={page?.sections || []}
            onChange={(links) => updatePage("footer_links", links)}
          />
        </Card>
      </div>

      <Separator />

      {/* Social Links */}
      <Card className="p-6 space-y-4">
        <h3 className="font-semibold text-lg">Social Media</h3>
        <SocialLinksEditor
          socialLinks={page.social_links || []}
          onChange={(links) => updatePage("social_links", links)}
        />
      </Card>

      <Separator />

      {/* CTA Controls */}
      <div>
        <h3 className="font-heading font-semibold text-lg mb-4 flex items-center gap-2">
          <MousePointerClick className="h-5 w-5" />
          Call-to-Action Options
        </h3>
        <CTAEditor page={page} setPage={setPage} />
      </div>

    </div>
  );
};