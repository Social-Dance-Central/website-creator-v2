/**
 * @file social-platform.ts
 * @description The social networks the site knows by id, their names, and which one a
 * button's link points to (the floating button shows that network's logo). Pure and
 * export-safe: no React, no DOM.
 */
import { normalizeUrl } from "./url-utils";

/**
 * A network's stored id. The footer's social links use these ids, except "telegram",
 * which only a link can resolve to.
 */
export type SocialPlatform =
  | "whatsapp"
  | "telegram"
  | "instagram"
  | "facebook"
  | "twitter"
  | "youtube"
  | "tiktok"
  | "linkedin"
  | "threads"
  | "pinterest"
  | "email";

/**
 * Brand names are the same in every language. "email" is a word, not a brand:
 * `socialPlatformLabel` translates it where the page's language is known. The editor
 * lists the networks in this order.
 */
export const SOCIAL_PLATFORM_NAMES: Record<SocialPlatform, string> = {
  whatsapp: "WhatsApp",
  telegram: "Telegram",
  instagram: "Instagram",
  facebook: "Facebook",
  twitter: "X (Twitter)",
  youtube: "YouTube",
  tiktok: "TikTok",
  linkedin: "LinkedIn",
  threads: "Threads",
  pinterest: "Pinterest",
  email: "Email",
};

/** The name of a known network, or undefined for any other id. */
export function socialPlatformName(platform: string): string | undefined {
  return Object.hasOwn(SOCIAL_PLATFORM_NAMES, platform)
    ? SOCIAL_PLATFORM_NAMES[platform as SocialPlatform]
    : undefined;
}

/**
 * Each network's link hosts. A rule matches the host itself or any subdomain of it
 * (`api.whatsapp.com`, `m.facebook.com`), never a host that merely ends in the same
 * letters (`netflix.com` is not `x.com`).
 */
const HOST_RULES: readonly (readonly [SocialPlatform, RegExp])[] = [
  ["whatsapp", /(^|\.)(wa\.me|whatsapp\.com)$/],
  ["telegram", /(^|\.)(t\.me|telegram\.me)$/],
  ["instagram", /(^|\.)(instagram\.com|instagr\.am|ig\.me)$/],
  ["facebook", /(^|\.)(facebook\.com|fb\.com|fb\.me)$/],
  ["twitter", /(^|\.)(x\.com|twitter\.com)$/],
  ["youtube", /(^|\.)(youtube\.com|youtu\.be)$/],
  ["tiktok", /(^|\.)tiktok\.com$/],
  ["linkedin", /(^|\.)(linkedin\.com|lnkd\.in)$/],
  ["threads", /(^|\.)threads\.(net|com)$/],
  // Pinterest serves each country from its own domain (pinterest.es, pinterest.co.uk).
  ["pinterest", /(^|\.)(pinterest\.[a-z]{2,3}|pinterest\.com?\.[a-z]{2}|pin\.it)$/],
];

/**
 * The network a button's action leads to, or null when it leads anywhere else (another
 * website, a page or section of this site, a phone number, nothing).
 *
 * `type` and `target` are the stored action, as `resolveCtaLink` reads them: a "whatsapp"
 * action holds a phone number, a "scroll-to-section" action a section id, and any other
 * type a URL. The URL is normalised the same way the button's link is (`normalizeUrl`), so
 * `wa.me/34600000000` typed without `https://` is recognised too.
 */
export function socialPlatformOfLink(
  type: string | undefined,
  target: string | null | undefined,
): SocialPlatform | null {
  if (!target) return null;
  if (type === "scroll-to-section") return null;
  if (type === "whatsapp") return /[0-9]/.test(target) ? "whatsapp" : null;

  const href = normalizeUrl(target);
  if (href.startsWith("mailto:")) return "email";
  if (!href.startsWith("http://") && !href.startsWith("https://")) return null;
  let host: string;
  try {
    host = new URL(href).hostname.toLowerCase();
  } catch {
    return null;
  }
  for (const [platform, rule] of HOST_RULES) {
    if (rule.test(host)) return platform;
  }
  return null;
}
