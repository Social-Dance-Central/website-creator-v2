/**
 * @file section-items.ts
 * @description The single home for the public renderers' section-item normalizers.
 *
 * WHY (audit T4). Ten section components each hand-rolled a `toXItem()` parser for the
 * very list the section schema already describes (`toHighlightItem`, `toAttributeItem`,
 * `toFaqItem`, `toDownloadFile`, `toLinkItem`, `toTestimonialItem`, `toTier`,
 * `toDetailItems`, `toFormFields`, `toSpamProtection`). They drifted, they were
 * invisible to the compiler, and they forced every list prop to be `unknown[]`. They now
 * live here, run ONCE at the renderer boundary (`SectionRenderer`), and hand the
 * components a typed array — the components render, they no longer parse.
 *
 * These are NOT redundant with the Zod schemas: they are the tolerance layer for stored
 * data that predates the schema (an attribute saved as a bare string, a link with no
 * `type`, a download with no `fileName`, a testimonial with no `quote`) and for the two
 * keys the schema never had (`link.animate`, `tier.ctaAnimate`). Exported customer sites
 * render their page JSON raw — it is never Zod-parsed — so this tolerance is load-bearing
 * and the behavior of each function is deliberately byte-for-byte the behavior of the
 * component parser it replaced.
 *
 * Pure, no runtime deps, type-only imports → export-safe (`src/lib/public`).
 */

import type {
  AttributeItem,
  CustomDetail,
  DownloadFile,
  FaqItem,
  FormField,
  HighlightItem,
  SpamProtection,
  TestimonialItem,
} from "@/types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function str(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** A download whose only guaranteed field is `url` — legacy rows may lack name/fileName. */
export type PublicDownloadFile = Partial<DownloadFile> & { url: string };

/**
 * A link button. Widens the schema's `LinkItem`: `type`/`style` stay open strings
 * (normalized downstream by `@/schemas/button`) and `animate` is a passthrough key the
 * schema never declared but stored data carries.
 */
export interface PublicLinkItem {
  label: string;
  type: string;
  target: string;
  style?: string;
  animate?: string;
}

/**
 * A pricing tier. Widens the schema's `PricingTier`: every display field is optional
 * (legacy tiers may lack a name/price), `features` is narrowed to the strings the tier
 * renders, and `ctaAnimate` is a passthrough key the schema never declared.
 */
export interface PublicPricingTier {
  name?: string;
  price?: number;
  currency?: string;
  period?: string;
  features: string[];
  ctaLabel?: string;
  ctaType?: string;
  ctaTarget?: string;
  ctaStyle?: string;
  ctaAnimate?: string;
  highlighted?: boolean;
}

/** A testimonial that can actually be rendered — the card is keyed on the author name. */
export type PublicTestimonial = TestimonialItem & { authorName: string };

/** Highlights: an item needs `text`; a non-string icon is dropped, not the item. */
export function toHighlightItems(input: unknown[] | undefined): HighlightItem[] {
  return (input ?? []).flatMap((item) => {
    if (!isRecord(item) || typeof item.text !== "string") return [];
    return [{ text: item.text, icon: str(item.icon) }];
  });
}

/** Attributes: a bare string is a legacy label-only attribute. */
export function toAttributeItems(input: unknown[] | undefined): AttributeItem[] {
  return (input ?? []).flatMap((item) => {
    if (typeof item === "string") return [{ label: item }];
    if (!isRecord(item) || typeof item.label !== "string") return [];
    return [{ label: item.label, icon: str(item.icon), url: str(item.url) }];
  });
}

/** Info/FAQ items: both the question and the answer must be present. */
export function toFaqItems(input: unknown[] | undefined): FaqItem[] {
  return (input ?? []).flatMap((item) => {
    if (!isRecord(item)) return [];
    if (typeof item.title !== "string" || typeof item.content !== "string") return [];
    return [{ title: item.title, content: item.content, openByDefault: item.openByDefault === true }];
  });
}

/** Downloads: an entry needs a `url`; the display name is resolved by the component. */
export function toDownloadFiles(input: unknown[] | undefined): PublicDownloadFile[] {
  return (input ?? []).flatMap((item) => {
    if (!isRecord(item) || typeof item.url !== "string") return [];
    return [{
      url: item.url,
      fileName: str(item.fileName),
      name: str(item.name),
      description: str(item.description),
      fileType: str(item.fileType),
      fileSize: typeof item.fileSize === "number" ? item.fileSize : undefined,
    }];
  });
}

/** Link buttons: a link needs a label and a target; a missing `type` means "url". */
export function toLinkItems(input: unknown[] | undefined): PublicLinkItem[] {
  return (input ?? []).flatMap((item) => {
    if (!isRecord(item)) return [];
    if (typeof item.label !== "string" || typeof item.target !== "string") return [];
    return [{
      label: item.label,
      type: str(item.type) ?? "url",
      target: item.target,
      style: str(item.style),
      animate: str(item.animate),
    }];
  });
}

/** Testimonials: the author name is required; a missing quote renders as empty. */
export function toTestimonialItems(input: unknown[] | undefined): PublicTestimonial[] {
  return (input ?? []).flatMap((item) => {
    if (!isRecord(item) || typeof item.authorName !== "string") return [];
    return [{
      quote: str(item.quote) ?? "",
      authorName: item.authorName,
      authorTitle: str(item.authorTitle),
      authorImage: str(item.authorImage),
      rating: typeof item.rating === "number" ? item.rating : undefined,
    }];
  });
}

/** Pricing tiers: never dropped — a tier with nothing usable still renders its card. */
export function toPricingTiers(input: unknown[] | undefined): PublicPricingTier[] {
  return (input ?? []).map((item) => {
    if (!isRecord(item)) return { features: [] };
    return {
      name: str(item.name),
      price: typeof item.price === "number" ? item.price : undefined,
      currency: str(item.currency),
      period: str(item.period),
      features: Array.isArray(item.features)
        ? item.features.filter((f): f is string => typeof f === "string")
        : [],
      ctaLabel: str(item.ctaLabel),
      ctaType: str(item.ctaType),
      ctaTarget: str(item.ctaTarget),
      ctaStyle: str(item.ctaStyle),
      ctaAnimate: str(item.ctaAnimate),
      highlighted: typeof item.highlighted === "boolean" ? item.highlighted : undefined,
    };
  });
}

/** Custom detail rows: any object is kept — every field is optional in the schema. */
export function toCustomDetails(input: unknown[] | undefined): CustomDetail[] {
  return (input ?? []).filter((x): x is CustomDetail => isRecord(x));
}

/**
 * Form fields: kept as long as the entry carries an `id`. Deliberately tolerant of an
 * unrecognized `type` — the renderer falls back to a text input, so dropping the field
 * (and silently losing a form question) would be worse than rendering it.
 */
export function toFormFields(input: unknown[] | undefined): FormField[] {
  return (input ?? []).filter((x): x is FormField => isRecord(x) && "id" in x);
}

/** Spam protection defaults — applied whenever the section stores no usable config. */
export const DEFAULT_SPAM_PROTECTION: SpamProtection = {
  enableHoneypot: true,
  enableTimeCheck: true,
  minimumTime: 3,
};

/** Spam-protection config, falling back to the honeypot + time-check defaults. */
export function toSpamProtection(input: unknown): SpamProtection {
  return isRecord(input) ? (input as SpamProtection) : DEFAULT_SPAM_PROTECTION;
}

/** One pool option handed to PollSection: a stable answer-key id and a non-empty label.
 *  Deliberately NO points — the quiz must not reveal which option is correct, so the point
 *  weights live only in the festival backend (see answer_poll). */
export interface PollOptionItem {
  id: string;
  label: string;
}

/**
 * Pool options: kept only when the entry carries a non-empty string `id` (the stored
 * answer key). The label falls back to the id so a half-filled option still renders. Point
 * weights are intentionally dropped here — they are server-side only.
 */
export function toPollOptions(input: unknown[] | undefined): PollOptionItem[] {
  return (input ?? []).flatMap((item) => {
    if (!isRecord(item)) return [];
    const id = str(item.id);
    if (!id) return [];
    const label = str(item.label);
    return [{ id, label: label && label.length > 0 ? label : id }];
  });
}
