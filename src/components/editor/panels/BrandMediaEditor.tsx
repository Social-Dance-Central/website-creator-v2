/**
 * @file BrandMediaEditor.tsx
 * @description "Brand & Media" editor for the Design tab — logo upload, logo alt
 * text, and hero background media (image/video) with overlay darkness and blur.
 * Restores the V1 "Brand & Media" section. Fields bind to the same page
 * properties used elsewhere in the editor.
 */

import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface BrandMediaEditorProps {
  page: Page;
  storeApi: EditorStoreApi;
}

export function BrandMediaEditor({ page, storeApi }: BrandMediaEditorProps) {
  const up = (updates: Partial<Page>) => {
    storeApi.getState().updatePage(updates);
  };

  const bgType = page.hero_background_type ?? "image";

  return (
    <div className="space-y-4">
      {/* Logo */}
      <ImageUpload
        label="Logo"
        value={page.logo ?? ""}
        onChange={(url) => { up({ logo: url }); }}
        pageId={page.id}
      />

      <div className="space-y-2">
        <Label htmlFor="brand_logo_alt">Logo Alt Text</Label>
        <Input
          id="brand_logo_alt"
          value={page.logo_alt ?? ""}
          onChange={(e) => { up({ logo_alt: e.target.value }); }}
          placeholder={page.title || "Company logo"}
        />
        <p className="text-xs text-muted-foreground">
          Describes your logo for screen readers and SEO
        </p>
      </div>

      {/* Hero background media */}
      <div className="space-y-2">
        <Label htmlFor="brand_hero_bg_type">Hero Background Type</Label>
        <Select
          value={bgType}
          onValueChange={(v) => { up({ hero_background_type: v ?? undefined }); }}
        >
          <SelectTrigger id="brand_hero_bg_type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="image">Image</SelectItem>
            <SelectItem value="video">Video</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {bgType === "video" ? (
        <div className="space-y-2">
          <Label htmlFor="brand_hero_video">Hero Video URL</Label>
          <Input
            id="brand_hero_video"
            value={page.hero_video ?? ""}
            onChange={(e) => { up({ hero_video: e.target.value }); }}
            placeholder="https://..."
          />
        </div>
      ) : (
        <ImageUpload
          label="Hero Image"
          value={page.hero_image ?? ""}
          onChange={(url) => { up({ hero_image: url }); }}
          pageId={page.id}
        />
      )}

      {/* Overlay darkness */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>Overlay Darkness</Label>
          <span className="text-xs text-muted-foreground">
            {page.hero_overlay_opacity ?? 50}%
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={page.hero_overlay_opacity ?? 50}
          onChange={(e) => { up({ hero_overlay_opacity: Number(e.target.value) }); }}
          className="w-full"
        />
      </div>

      {/* Background blur (boolean toggle in v2's data model) */}
      <div className="flex items-center justify-between p-3 rounded-xl bg-muted/50">
        <div className="space-y-0.5">
          <Label htmlFor="brand_hero_blur" className="text-sm font-medium cursor-pointer">
            Background Blur
          </Label>
          <p className="text-xs text-muted-foreground">Soften the hero background</p>
        </div>
        <Switch
          id="brand_hero_blur"
          checked={page.hero_blur ?? false}
          onCheckedChange={(v) => { up({ hero_blur: v }); }}
        />
      </div>
    </div>
  );
}
