/**
 * @file BrandMediaEditor.tsx
 * @description "Brand" editor for the Design tab — logo upload and logo alt
 * text. Hero background media now lives in the Personalise tab's "Hero Media"
 * section. Fields bind to the same page properties used elsewhere in the editor.
 */

import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { Input } from "@/components/ui/input";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { useTranslation } from "react-i18next";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface BrandMediaEditorProps {
  page: Page;
  storeApi: EditorStoreApi;
}

export function BrandMediaEditor({ page, storeApi }: BrandMediaEditorProps) {
  const { t } = useTranslation("editor");
  const up = (updates: Partial<Page>) => {
    storeApi.getState().updatePage(updates);
  };

  return (
    <div className="space-y-4">
      {/* Logo */}
      <ImageUpload
        label={t("Logo")}
        value={page.logo ?? ""}
        onChange={(url) => { up({ logo: url }); }}
        pageId={page.id}
      />

      <FieldRow
        label={t("Logo alt text")}
        htmlFor="brand_logo_alt"
        help={t("Describes your logo for screen readers and SEO")}
      >
        <Input
          id="brand_logo_alt"
          value={page.logo_alt ?? ""}
          onChange={(e) => { up({ logo_alt: e.target.value }); }}
          placeholder={page.title || t("Company logo")}
        />
      </FieldRow>
    </div>
  );
}
