import type { z } from "zod";
import type {
  sectionSchema,
  unknownSectionSchema,
  sectionTypeSchema,
  sectionLayoutSchema,
  backgroundTypeSchema,
  navigationModeSchema,
} from "@/schemas/section";
import type { pageSchema } from "@/schemas/page";
import type { COLOR_TOKENS } from "@shared/color-tokens";
import type { blogPostSchema } from "@/schemas/blog";
import type { translationSchema } from "@/schemas/translation";
import type {
  socialLinkSchema,
  footerLinkSchema,
  galleryImageSchema,
  downloadFileSchema,
  formFieldSchema,
  spamProtectionSchema,
  highlightItemSchema,
  faqItemSchema,
  attributeItemSchema,
  linkItemSchema,
  testimonialItemSchema,
  pricingTierSchema,
  customDetailSchema,
} from "@/schemas/common";
import type {
  aboutContentSchema,
  highlightsContentSchema,
  infoContentSchema,
  attributesContentSchema,
  testimonialsContentSchema,
  blogContentSchema,
  countdownContentSchema,
  galleryContentSchema,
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

export type Section = z.infer<typeof sectionSchema>;
export type UnknownSection = z.infer<typeof unknownSectionSchema>;
export type SectionType = z.infer<typeof sectionTypeSchema>;
export type SectionLayout = z.infer<typeof sectionLayoutSchema>;
export type BackgroundType = z.infer<typeof backgroundTypeSchema>;
export type NavigationMode = z.infer<typeof navigationModeSchema>;

export type Page = z.infer<typeof pageSchema>;
export type BlogPost = z.infer<typeof blogPostSchema>;
export type Translation = z.infer<typeof translationSchema>;

export type SocialLink = z.infer<typeof socialLinkSchema>;
export type FooterLink = z.infer<typeof footerLinkSchema>;
export type GalleryImage = z.infer<typeof galleryImageSchema>;
export type DownloadFile = z.infer<typeof downloadFileSchema>;
export type FormField = z.infer<typeof formFieldSchema>;
export type SpamProtection = z.infer<typeof spamProtectionSchema>;
export type HighlightItem = z.infer<typeof highlightItemSchema>;
export type FaqItem = z.infer<typeof faqItemSchema>;
export type AttributeItem = z.infer<typeof attributeItemSchema>;
export type LinkItem = z.infer<typeof linkItemSchema>;
export type TestimonialItem = z.infer<typeof testimonialItemSchema>;
export type PricingTier = z.infer<typeof pricingTierSchema>;
export type CustomDetail = z.infer<typeof customDetailSchema>;

/**
 * Resolved color values for a page, merging user settings with SDC defaults.
 * The color keys are derived from the shared color-token registry (single source
 * of truth); `logo`/`banner`/`heroImage` are assets, not `color_*` fields.
 */
export type EffectiveColors = {
  logo: string;
  banner: string;
  heroImage: string;
  /** Optional mobile hero image; falls back to `heroImage` when unset. */
  heroImageMobile?: string;
} & {
  [K in (typeof COLOR_TOKENS)[number]["eff"]]: string;
};

/** Style settings extracted from page data, used by public style helpers. */
export interface StyleSettings {
  animationStyle: string;
  animationSpeed: string;
  ctaAnimationType: string;
  floatingCtaAnimationType: string;
  bottomCtaAnimationType: string;
  sectionAnimationType: string;
  cardBorderRadius: string;
  cardShadowIntensity: string;
  gradientDirection: string;
  buttonStyle: string;
  /** Section-button attention animation type ("Button Effect Style"). */
  buttonAnimationType: string;
  /** Whether section buttons animate by default (per-button override wins). */
  buttonAnimationDefault: boolean;
  fontHeading: string;
  fontBody: string;
}

export type AboutContent = z.infer<typeof aboutContentSchema>;
export type HighlightsContent = z.infer<typeof highlightsContentSchema>;
export type InfoContent = z.infer<typeof infoContentSchema>;
export type AttributesContent = z.infer<typeof attributesContentSchema>;
export type TestimonialsContent = z.infer<typeof testimonialsContentSchema>;
export type BlogContent = z.infer<typeof blogContentSchema>;
export type CountdownContent = z.infer<typeof countdownContentSchema>;
export type GalleryContent = z.infer<typeof galleryContentSchema>;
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
