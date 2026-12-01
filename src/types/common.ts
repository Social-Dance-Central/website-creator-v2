import type { z } from "zod";
import type {
  socialLinkSchema,
  footerLinkSchema,
  heroSlideSchema,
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
  scheduleDaySchema,
  scheduleRoomSchema,
  scheduleCategorySchema,
  scheduleLevelSchema,
  scheduleSessionSchema,
  scheduleTeamSchema,
  scheduleArtistSchema,
  sessionListItemSchema,
  customDetailSchema,
  openingHoursRowSchema,
} from "@/schemas/common";

export type SocialLink = z.infer<typeof socialLinkSchema>;
export type FooterLink = z.infer<typeof footerLinkSchema>;
export type HeroSlide = z.infer<typeof heroSlideSchema>;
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
export type ScheduleDay = z.infer<typeof scheduleDaySchema>;
export type ScheduleRoom = z.infer<typeof scheduleRoomSchema>;
export type ScheduleCategory = z.infer<typeof scheduleCategorySchema>;
export type ScheduleLevel = z.infer<typeof scheduleLevelSchema>;
export type ScheduleSession = z.infer<typeof scheduleSessionSchema>;
export type ScheduleTeam = z.infer<typeof scheduleTeamSchema>;
export type ScheduleArtist = z.infer<typeof scheduleArtistSchema>;
export type SessionListItem = z.infer<typeof sessionListItemSchema>;
export type CustomDetail = z.infer<typeof customDetailSchema>;
export type OpeningHoursRow = z.infer<typeof openingHoursRowSchema>;
