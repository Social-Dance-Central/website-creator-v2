import type { z } from "zod";
import type {
  sectionSchema,
  unknownSectionSchema,
  sectionTypeSchema,
  sectionLayoutSchema,
  backgroundTypeSchema,
  navigationModeSchema,
} from "@/schemas/section";

export type Section = z.infer<typeof sectionSchema>;
export type UnknownSection = z.infer<typeof unknownSectionSchema>;
export type SectionType = z.infer<typeof sectionTypeSchema>;
export type SectionLayout = z.infer<typeof sectionLayoutSchema>;
export type BackgroundType = z.infer<typeof backgroundTypeSchema>;
export type NavigationMode = z.infer<typeof navigationModeSchema>;
