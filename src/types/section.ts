import type { z } from "zod";
import type {
  sectionSchema,
  unknownSectionSchema,
  sectionTypeSchema,
  sectionLayoutSchema,
} from "@/schemas/section";

export type Section = z.infer<typeof sectionSchema>;
export type UnknownSection = z.infer<typeof unknownSectionSchema>;
export type SectionType = z.infer<typeof sectionTypeSchema>;
export type SectionLayout = z.infer<typeof sectionLayoutSchema>;
