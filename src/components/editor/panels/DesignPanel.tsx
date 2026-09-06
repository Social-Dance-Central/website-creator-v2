/**
 * @file DesignPanel.tsx
 * @description Container that renders Colors, Typography, Animation and Effects
 * sub-editors inside Accordion sections.
 */

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Palette, Type, Sparkles, Square, Paintbrush, Image as ImageIcon, MousePointerClick } from "lucide-react";
import { BrandMediaEditor } from "./BrandMediaEditor";
import { ThemesEditor } from "./ThemesEditor";
import { ColorsEditor } from "./ColorsEditor";
import { TypographyEditor } from "./TypographyEditor";
import { AnimationEditor } from "./AnimationEditor";
import { EffectsEditor } from "./EffectsEditor";
import { ButtonEffectsEditor } from "./ButtonEffectsEditor";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface DesignPanelProps {
  page: Page;
  storeApi: EditorStoreApi;
}

export function DesignPanel({ page, storeApi }: DesignPanelProps) {
  return (
    <Accordion multiple defaultValue={["brand-media", "themes", "colors"]} className="w-full">
      <AccordionItem value="brand-media">
        <AccordionTrigger className="text-sm font-medium">
          <span className="flex items-center gap-2">
            <ImageIcon className="h-4 w-4" />
            Brand
          </span>
        </AccordionTrigger>
        <AccordionContent>
          <BrandMediaEditor page={page} storeApi={storeApi} />
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="themes">
        <AccordionTrigger className="text-sm font-medium">
          <span className="flex items-center gap-2">
            <Paintbrush className="h-4 w-4" />
            Color Presets
          </span>
        </AccordionTrigger>
        <AccordionContent>
          <ThemesEditor page={page} storeApi={storeApi} />
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="colors">
        <AccordionTrigger className="text-sm font-medium">
          <span className="flex items-center gap-2">
            <Palette className="h-4 w-4" />
            Colors
          </span>
        </AccordionTrigger>
        <AccordionContent>
          <ColorsEditor page={page} storeApi={storeApi} />
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="typography">
        <AccordionTrigger className="text-sm font-medium">
          <span className="flex items-center gap-2">
            <Type className="h-4 w-4" />
            Typography
          </span>
        </AccordionTrigger>
        <AccordionContent>
          <TypographyEditor page={page} storeApi={storeApi} />
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="animations">
        <AccordionTrigger className="text-sm font-medium">
          <span className="flex items-center gap-2">
            <Sparkles className="h-4 w-4" />
            Animations
          </span>
        </AccordionTrigger>
        <AccordionContent>
          <AnimationEditor page={page} storeApi={storeApi} />
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="effects">
        <AccordionTrigger className="text-sm font-medium">
          <span className="flex items-center gap-2">
            <Square className="h-4 w-4" />
            Card Effects
          </span>
        </AccordionTrigger>
        <AccordionContent>
          <EffectsEditor page={page} storeApi={storeApi} />
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="cta-effects">
        <AccordionTrigger className="text-sm font-medium">
          <span className="flex items-center gap-2">
            <MousePointerClick className="h-4 w-4" />
            Button Effects
          </span>
        </AccordionTrigger>
        <AccordionContent>
          <ButtonEffectsEditor page={page} storeApi={storeApi} />
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
