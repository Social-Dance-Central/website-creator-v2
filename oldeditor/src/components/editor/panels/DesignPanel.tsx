import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Palette, Sparkles, Square, Type, Paintbrush } from "lucide-react";
import { ThemesEditor } from "./ThemesEditor";
import { DesignEditor } from "./DesignEditor";
import { AnimationEditor } from "./AnimationEditor";
import { EffectsEditor } from "./EffectsEditor";
import { TypographyEditor } from "./TypographyEditor";
import { Page } from "@/types/page";

interface DesignPanelProps {
  page: Page;
  setPage: (page: Page) => void;
}

export const DesignPanel = ({ page, setPage }: DesignPanelProps) => {
  return (
    <Accordion type="multiple" defaultValue={["themes", "colors"]} className="w-full">
      <AccordionItem value="themes">
        <AccordionTrigger className="text-sm font-medium">
          <span className="flex items-center gap-2">
            <Paintbrush className="h-4 w-4" />
            Themes
          </span>
        </AccordionTrigger>
        <AccordionContent>
          <ThemesEditor page={page} setPage={setPage} />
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
          <DesignEditor page={page} setPage={setPage} />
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
          <AnimationEditor page={page} setPage={setPage} />
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="effects">
        <AccordionTrigger className="text-sm font-medium">
          <span className="flex items-center gap-2">
            <Square className="h-4 w-4" />
            Effects
          </span>
        </AccordionTrigger>
        <AccordionContent>
          <EffectsEditor page={page} setPage={setPage} />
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
          <TypographyEditor page={page} setPage={setPage} />
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
};
