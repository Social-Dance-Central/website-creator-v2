import { z } from "zod";

export const socialLinkSchema = z.object({
  platform: z.string(),
  url: z.string(),
});

export const footerLinkSchema = z.object({
  label: z.string(),
  type: z.enum(["url", "internal"]),
  target: z.string(),
});

export const galleryImageSchema = z.object({
  url: z.string(),
  altText: z.string().optional(),
  caption: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
});

export const downloadFileSchema = z.object({
  url: z.string(),
  name: z.string(),
  fileName: z.string(),
  fileSize: z.number().optional(),
  fileType: z.string().optional(),
  description: z.string().optional(),
});

export const formFieldSchema = z.object({
  id: z.string(),
  label: z.string(),
  type: z.enum(["text", "email", "phone", "textarea", "select", "date", "checkbox", "file"]),
  required: z.boolean().optional(),
  options: z.array(z.string()).optional(),
  acceptedFileTypes: z.string().optional(),
});

export const spamProtectionSchema = z.object({
  enableHoneypot: z.boolean().optional(),
  enableTimeCheck: z.boolean().optional(),
  minimumTime: z.number().optional(),
  maxSubmissionsPerHour: z.number().optional(),
});

export const highlightItemSchema = z.object({
  text: z.string(),
  icon: z.string().optional(),
});

export const faqItemSchema = z.object({
  title: z.string(),
  content: z.string(),
  openByDefault: z.boolean().optional(),
});

export const attributeItemSchema = z.object({
  label: z.string(),
  icon: z.string().optional(),
  url: z.string().optional(),
});

export const linkItemSchema = z.object({
  label: z.string(),
  target: z.string(),
  type: z.string(),
  showInHero: z.boolean().optional(),
});

export const testimonialItemSchema = z.object({
  quote: z.string(),
  author: z.string().optional(),
  authorName: z.string().optional(),
  authorTitle: z.string().optional(),
  photo: z.string().optional(),
  authorImage: z.string().optional(),
  rating: z.number().optional(),
});

export const pricingTierSchema = z.object({
  name: z.string(),
  price: z.coerce.number(),
  currency: z.string().optional(),
  period: z.string().optional(),
  highlighted: z.boolean().optional(),
  features: z.array(z.string()),
  ctaLabel: z.string().optional(),
  ctaTarget: z.string().optional(),
});

export const customDetailSchema = z.object({
  label: z.string().optional(),
  value: z.string().optional(),
  title: z.string().optional(),
  description: z.string().optional(),
});

export const alignmentSchema = z.enum(["left", "center", "right"]).optional();
export const blockAlignmentSchema = z.enum(["none", "left", "center", "right"]).optional();
