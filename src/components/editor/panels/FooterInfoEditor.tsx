import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import type { Page, Translation } from "@/types";

interface FooterInfoEditorProps {
  page: Page;
  updatePage: (updates: Partial<Page>) => void;
  /** Hide the internal "Footer Information" heading + Card box (used when embedded
   * in a PanelGroup, which supplies its own title). Default false keeps standalone use. */
  hideHeading?: boolean;
}

export function FooterInfoEditor({ page, updatePage, hideHeading = false }: FooterInfoEditorProps) {
  const { isDefaultLanguage, getTranslatedValue, updateTranslation } = useEditorLanguage();

  const tv = (field: keyof Translation) =>
    (getTranslatedValue(page, field) as string | undefined) ?? "";

  const setT = (field: keyof Translation, value: string) => {
    if (isDefaultLanguage) {
      updatePage({ [field]: value });
    } else {
      updatePage({ translations: updateTranslation(page, field, value).translations });
    }
  };

  const Wrapper = hideHeading ? "div" : Card;

  return (
    <div className="space-y-4">
      {!hideHeading && <Label className="text-sm font-medium">Footer Information</Label>}
      <Wrapper className={hideHeading ? "space-y-4" : "p-4 space-y-4"}>
        <div className="space-y-2">
          <Label htmlFor="business_name">Business Name</Label>
          <Input
            id="business_name"
            value={tv("business_name")}
            onChange={(e) => { setT("business_name", e.target.value); }}
            placeholder="Your Dance Studio"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="business_description">Description</Label>
          <Textarea
            id="business_description"
            value={tv("business_description")}
            onChange={(e) => { setT("business_description", e.target.value); }}
            placeholder="A brief description of your business"
            rows={3}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="business_address">Address</Label>
          <Input
            id="business_address"
            value={page.business_address ?? ""}
            onChange={(e) => { updatePage({ business_address: e.target.value }); }}
            placeholder="123 Dance Street, City, Country"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="business_email">Email</Label>
          <Input
            id="business_email"
            type="email"
            value={page.business_email ?? ""}
            onChange={(e) => { updatePage({ business_email: e.target.value }); }}
            placeholder="hello@example.com"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="business_phone">Phone</Label>
          <Input
            id="business_phone"
            type="tel"
            value={page.business_phone ?? ""}
            onChange={(e) => { updatePage({ business_phone: e.target.value }); }}
            placeholder="+1 234 567 8900"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="business_website">Website</Label>
          <Input
            id="business_website"
            type="url"
            value={page.business_website ?? ""}
            onChange={(e) => { updatePage({ business_website: e.target.value }); }}
            placeholder="https://example.com"
          />
        </div>
      </Wrapper>
    </div>
  );
}
