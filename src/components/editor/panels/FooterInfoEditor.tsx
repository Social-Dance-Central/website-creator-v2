import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { PanelFieldLabel } from "@/components/editor/shared/PanelGroup";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import type { Page, Translation } from "@/types";
import type { UpdatePage } from "@/store";

interface FooterInfoEditorProps {
  page: Page;
  updatePage: UpdatePage;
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
      // Read-modify-write against the LIVE page: `page` here is a render
      // snapshot, and writing the whole `translations` object back from it
      // reverts anything edited since that render (C8).
      updatePage((live) => ({
        translations: updateTranslation(live, field, value).translations,
      }));
    }
  };

  const Wrapper = hideHeading ? "div" : Card;

  return (
    <div className="space-y-4">
      {!hideHeading && <PanelFieldLabel>Footer Information</PanelFieldLabel>}
      <Wrapper className={hideHeading ? "space-y-4" : "p-4 space-y-4"}>
        <FieldRow label="Business name" htmlFor="business_name">
          <Input
            id="business_name"
            value={tv("business_name")}
            onChange={(e) => { setT("business_name", e.target.value); }}
            placeholder="Your Dance Studio"
          />
        </FieldRow>

        <FieldRow label="Description" htmlFor="business_description">
          <Textarea
            id="business_description"
            value={tv("business_description")}
            onChange={(e) => { setT("business_description", e.target.value); }}
            placeholder="A brief description of your business"
            rows={3}
          />
        </FieldRow>

        <FieldRow label="Address" htmlFor="business_address">
          <Input
            id="business_address"
            value={page.business_address ?? ""}
            onChange={(e) => { updatePage({ business_address: e.target.value }); }}
            placeholder="123 Dance Street, City, Country"
          />
        </FieldRow>

        <FieldRow label="Email" htmlFor="business_email">
          <Input
            id="business_email"
            type="email"
            value={page.business_email ?? ""}
            onChange={(e) => { updatePage({ business_email: e.target.value }); }}
            placeholder="hello@example.com"
          />
        </FieldRow>

        <FieldRow label="Phone" htmlFor="business_phone">
          <Input
            id="business_phone"
            type="tel"
            value={page.business_phone ?? ""}
            onChange={(e) => { updatePage({ business_phone: e.target.value }); }}
            placeholder="+1 234 567 8900"
          />
        </FieldRow>

        <FieldRow label="Website" htmlFor="business_website">
          <Input
            id="business_website"
            type="url"
            value={page.business_website ?? ""}
            onChange={(e) => { updatePage({ business_website: e.target.value }); }}
            placeholder="https://example.com"
          />
        </FieldRow>
      </Wrapper>
    </div>
  );
}
