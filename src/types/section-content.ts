import type { z } from "zod";
import type {
  aboutContentSchema,
  highlightsContentSchema,
  infoContentSchema,
  attributesContentSchema,
  testimonialsContentSchema,
  blogContentSchema,
  countdownContentSchema,
  imageContentSchema,
  videoContentSchema,
  downloadsContentSchema,
  linksContentSchema,
  buttonContentSchema,
  enhancedGalleryContentSchema,
  locationContentSchema,
  detailsContentSchema,
  pricingContentSchema,
  formContentSchema,
  ticketTailorContentSchema,
  htmlBlockContentSchema,
  scriptContentSchema,
  shortcodeContentSchema,
} from "@/schemas/section-content";

export type AboutContent = z.infer<typeof aboutContentSchema>;
export type HighlightsContent = z.infer<typeof highlightsContentSchema>;
export type InfoContent = z.infer<typeof infoContentSchema>;
export type AttributesContent = z.infer<typeof attributesContentSchema>;
export type TestimonialsContent = z.infer<typeof testimonialsContentSchema>;
export type BlogContent = z.infer<typeof blogContentSchema>;
export type CountdownContent = z.infer<typeof countdownContentSchema>;
export type ImageContent = z.infer<typeof imageContentSchema>;
export type VideoContent = z.infer<typeof videoContentSchema>;
export type DownloadsContent = z.infer<typeof downloadsContentSchema>;
export type LinksContent = z.infer<typeof linksContentSchema>;
export type ButtonContent = z.infer<typeof buttonContentSchema>;
export type EnhancedGalleryContent = z.infer<typeof enhancedGalleryContentSchema>;
export type LocationContent = z.infer<typeof locationContentSchema>;
export type DetailsContent = z.infer<typeof detailsContentSchema>;
export type PricingContent = z.infer<typeof pricingContentSchema>;
export type FormContent = z.infer<typeof formContentSchema>;
export type TicketTailorContent = z.infer<typeof ticketTailorContentSchema>;
export type HtmlBlockContent = z.infer<typeof htmlBlockContentSchema>;
export type ScriptContent = z.infer<typeof scriptContentSchema>;
export type ShortcodeContent = z.infer<typeof shortcodeContentSchema>;
