/**
 * @file social-icons.tsx
 * @description Social platform icons shared by the full footer (FooterSection) and
 * the compact app-mode footer (AppFooter). Export-safe.
 */

import { Music, MessageCircle, Pin, AtSign, Mail } from "lucide-react";
import type { SocialLink } from "@/types";
import { t } from "@/lib/public/ui-strings";

/** Brand names are the same in every language. */
const SOCIAL_BRAND_LABELS: Record<string, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  twitter: "X (Twitter)",
  youtube: "YouTube",
  tiktok: "TikTok",
  linkedin: "LinkedIn",
  threads: "Threads",
  pinterest: "Pinterest",
  whatsapp: "WhatsApp",
};

/**
 * The human accessible name of a social link ("Instagram", not the stored id
 * "instagram"); "email" is a word, so it is translated, and so is "WhatsApp group"
 * when the link (`url`) is a group invite. An unknown platform id is returned as stored.
 */
export function socialPlatformLabel(platform: string, lang: string | undefined, url?: string): string {
  if (platform === "email") return t("socialEmail", lang);
  if (platform === "whatsapp" && url && isWhatsAppGroupLink(url)) return t("socialWhatsAppGroup", lang);
  return SOCIAL_BRAND_LABELS[platform] ?? platform;
}

/** A WhatsApp group invite (chat.whatsapp.com/…), as opposed to a chat with one number (wa.me/…). */
export function isWhatsAppGroupLink(url: string): boolean {
  const trimmed = url.trim();
  try {
    return new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`).hostname.toLowerCase() === "chat.whatsapp.com";
  } catch {
    return false;
  }
}

/**
 * Link attributes for a social link: `mailto:` for "email" (opens the mail app in
 * place), otherwise the profile URL (https:// added when missing) in a new tab.
 */
export function socialLinkAnchor(link: SocialLink): { href: string; target?: string; rel?: string } {
  const url = link.url.trim();
  if (link.platform === "email") return { href: `mailto:${url.replace(/^mailto:/i, "")}` };
  return {
    href: url.startsWith("http") ? url : `https://${url}`,
    target: "_blank",
    rel: "noopener noreferrer",
  };
}

/** Returns a simple SVG icon for social platforms (using non-deprecated lucide icons where possible). */
export function getSocialIcon(platform: string) {
  // Use simple inline SVGs for deprecated brand icons; lucide non-brand icons for the rest
  switch (platform) {
    case "facebook":
      return (
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
        </svg>
      );
    case "instagram":
      return (
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="0.5" fill="currentColor" />
        </svg>
      );
    case "twitter":
      return (
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      );
    case "youtube":
      return (
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M22.54 6.42a2.78 2.78 0 0 0-1.95-1.97C18.88 4 12 4 12 4s-6.88 0-8.59.45A2.78 2.78 0 0 0 1.46 6.42 29 29 0 0 0 1 12a29 29 0 0 0 .46 5.58 2.78 2.78 0 0 0 1.95 1.97C5.12 20 12 20 12 20s6.88 0 8.59-.45a2.78 2.78 0 0 0 1.95-1.97A29 29 0 0 0 23 12a29 29 0 0 0-.46-5.58z" />
          <polygon points="9.75 15.02 15.5 12 9.75 8.98 9.75 15.02" fill="white" />
        </svg>
      );
    case "tiktok":    return <Music className="h-5 w-5" />;
    case "linkedin":
      return (
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
          <rect x="2" y="9" width="4" height="12" />
          <circle cx="4" cy="4" r="2" />
        </svg>
      );
    case "threads":   return <AtSign className="h-5 w-5" />;
    case "pinterest": return <Pin className="h-5 w-5" />;
    case "whatsapp":  return <MessageCircle className="h-5 w-5" />;
    case "email":     return <Mail className="h-5 w-5" />;
    default:          return null;
  }
}
