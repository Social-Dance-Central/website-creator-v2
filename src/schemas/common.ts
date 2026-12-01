import { z } from "zod";

/**
 * Every item schema in this file is `.loose()`.
 *
 * These objects are stored inside section `content` jsonb and are read
 * DEFENSIVELY everywhere downstream (renderers coerce with `str()`/optional
 * chaining, editors patch key-by-key), so an unknown key is harmless — while
 * STRIPPING one is real data loss: `fetchPage` (src/lib/supabase/queries.ts)
 * hands the *parsed* page to the editor store, so any key zod drops here is
 * gone from the next save. The export worker does not parse, so a stripped key
 * also produces editor/worker drift ("it looks right published, it vanishes on
 * reload"). Keep new fields declared AND keep `.loose()`.
 */

export const socialLinkSchema = z.object({
  id: z.string().optional(),
  platform: z.string(),
  url: z.string(),
}).loose();

export const footerLinkSchema = z.object({
  id: z.string().optional(),
  label: z.string(),
  type: z.enum(["url", "internal"]),
  target: z.string(),
}).loose();

/** One poster in the page hero's carousel (`hero_background_type: "carousel"`). */
export const heroSlideSchema = z.object({
  id: z.string(),
  image: z.string(),
  alt: z.string().optional(),
}).loose();

export const galleryImageSchema = z.object({
  id: z.string().optional(),
  url: z.string(),
  altText: z.string().optional(),
  caption: z.string().optional(),
  /** Optional longer text shown under the image in the lightbox (artist bio). */
  description: z.string().optional(),
  /** Optional muted clip played over the card on hover/tap (enhanced gallery "portrait" fit). */
  videoUrl: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
}).loose();

export const downloadFileSchema = z.object({
  id: z.string().optional(),
  url: z.string(),
  name: z.string(),
  fileName: z.string(),
  fileSize: z.number().optional(),
  fileType: z.string().optional(),
  description: z.string().optional(),
}).loose();

export const formFieldSchema = z.object({
  id: z.string(),
  label: z.string(),
  type: z.enum(["text", "email", "phone", "textarea", "select", "date", "checkbox", "file"]),
  required: z.boolean().optional(),
  options: z.array(z.string()).optional(),
  acceptedFileTypes: z.string().optional(),
}).loose();

export const spamProtectionSchema = z.object({
  enableHoneypot: z.boolean().optional(),
  enableTimeCheck: z.boolean().optional(),
  minimumTime: z.number().optional(),
  maxSubmissionsPerHour: z.number().optional(),
}).loose();

export const highlightItemSchema = z.object({
  /** Stable identity for CRDT-safe reordering/editing (Slice 2). Optional — legacy
   *  content predates this field and is lazily backfilled at load (stableItemIds
   *  in server/shared/page-normalization.ts). */
  id: z.string().optional(),
  text: z.string(),
  icon: z.string().optional(),
}).loose();

export const faqItemSchema = z.object({
  /** Stable identity for CRDT-safe reordering/editing (Slice 2). Optional — legacy
   *  content predates this field and is lazily backfilled at load (stableItemIds
   *  in server/shared/page-normalization.ts). */
  id: z.string().optional(),
  title: z.string(),
  content: z.string(),
  openByDefault: z.boolean().optional(),
}).loose();

export const attributeItemSchema = z.object({
  /** Stable identity for CRDT-safe reordering/editing (Slice 2). Optional — legacy
   *  content predates this field and is lazily backfilled at load (stableItemIds
   *  in server/shared/page-normalization.ts). */
  id: z.string().optional(),
  label: z.string(),
  icon: z.string().optional(),
  url: z.string().optional(),
}).loose();

export const linkItemSchema = z.object({
  /** Stable identity for CRDT-safe reordering/editing (Slice 2). Optional — legacy
   *  content predates this field and is lazily backfilled at load (stableItemIds
   *  in server/shared/page-normalization.ts). */
  id: z.string().optional(),
  label: z.string(),
  target: z.string(),
  type: z.string(),
  // Optional per-link style; unset means "follow the page's global button
  // style". Never rejects old data (which had no style at all).
  style: z.enum(["solid", "outline", "secondary", "gradient"]).optional(),
  /** Per-link attention-animation override ("Off / Default / On"); absent =
   *  follow the page's `button_animation_default`. Written by LinksEditor via
   *  `linkItemFromButtonConfig` (src/schemas/button.ts) and read back by
   *  `buttonConfigFromLinkItem` — it MUST be declared here or the strict parse
   *  in `fetchPage` drops it and the toggle silently resets on reload. */
  animate: z.enum(["on", "off"]).optional(),
  showInHero: z.boolean().optional(),
}).loose();

export const testimonialItemSchema = z.object({
  /** Stable identity for CRDT-safe reordering/editing (Slice 2). Optional — legacy
   *  content predates this field and is lazily backfilled at load (stableItemIds
   *  in server/shared/page-normalization.ts). */
  id: z.string().optional(),
  quote: z.string(),
  authorName: z.string().optional(),
  authorTitle: z.string().optional(),
  authorImage: z.string().optional(),
  rating: z.number().optional(),
}).loose();

/** Schedule (festival app): one festival day. `date` is ISO `YYYY-MM-DD`; the
 *  public schedule opens on the day matching today's date. */
export const scheduleDaySchema = z.object({
  id: z.string().optional(),
  label: z.string(),
  date: z.string().optional(),
}).loose();

/** Schedule: one room (a column of the room grid, in list order). */
export const scheduleRoomSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
}).loose();

/** Schedule: a session category — colours its cards and appears in the legend. */
export const scheduleCategorySchema = z.object({
  id: z.string().optional(),
  label: z.string(),
  color: z.string().optional(),
  hideInLegend: z.boolean().optional(),
}).loose();

/** Schedule: a level ("Open level", "Intermediate"…) — a coloured badge on
 *  its sessions' cards and popup, and an option of the public Level filter. */
export const scheduleLevelSchema = z.object({
  id: z.string().optional(),
  label: z.string(),
  color: z.string().optional(),
}).loose();

/** Schedule: an artist photo, shown on every session whose artist names
 *  include `name` (or one of its comma-separated `aliases`). `size` scales the
 *  photo relative to the others (percent, default 100) so artists whose photos
 *  are framed differently still look the same size side by side. */
export const scheduleArtistSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  aliases: z.string().optional(),
  photo: z.string().optional(),
  size: z.number().optional(),
  /** The artist's public profile shows `linkImage` as a tappable card opening `linkUrl`
   *  (a promo/getaway card); the card shows only when both are set. */
  linkImage: z.string().optional(),
  linkUrl: z.string().optional(),
}).loose();

/** Schedule: a team / team / house. `emblem` (badge), `logo` (wordmark) and
 *  `background` (artwork behind its cards) are image URLs. */
export const scheduleTeamSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  fullName: z.string().optional(),
  tagline: z.string().optional(),
  color: z.string().optional(),
  emblem: z.string().optional(),
  logo: z.string().optional(),
  background: z.string().optional(),
  /** The team's WhatsApp group invite, shown to the team's members under their points (Accounts). */
  groupUrl: z.string().optional(),
  /** Scoreboard points (Teams & scores). */
  points: z.number().optional(),
}).loose();

/** Session list entry: a schedule session as a box (`session`) or as a team
 *  row (`team`), or a `heading` line. `detail` replaces a box's second line. */
export const sessionListItemSchema = z.object({
  id: z.string().optional(),
  kind: z.enum(["session", "team", "heading"]),
  sessionId: z.string().optional(),
  text: z.string().optional(),
  detail: z.string().optional(),
}).loose();

/** Schedule: one session. `roomId` "all" (or empty) spans every room;
 *  `start`/`end` are `HH:MM`; `timeLabel` replaces the shown time (e.g. "After shows"). */
export const scheduleSessionSchema = z.object({
  id: z.string().optional(),
  dayId: z.string().optional(),
  title: z.string(),
  artists: z.string().optional(),
  /** No artist: `artists` is ignored and `subtitle` is the line under the title. */
  noArtist: z.boolean().optional(),
  subtitle: z.string().optional(),
  start: z.string().optional(),
  end: z.string().optional(),
  timeLabel: z.string().optional(),
  roomId: z.string().optional(),
  categoryId: z.string().optional(),
  /** Level badge (see scheduleLevelSchema). */
  levelId: z.string().optional(),
  /** A team's own session: styled with the team and listed on its card. */
  teamId: z.string().optional(),
  track: z.string().optional(),
  location: z.string().optional(),
  description: z.string().optional(),
  /** Background artwork behind this session's card (image URL). Takes precedence
   *  over the team's `background` when set. */
  background: z.string().optional(),
  /** Points scoring. `0` means this session gives no points: it stays on the
   *  schedule but drops out of the `/manage` points scanner (a show, talk or
   *  tour). Unset (or any other value) = scorable with the festival's class
   *  points, like a normal class. */
  points: z.number().optional(),
  /** A party: the points scanner offers it twice — an arrival scan (start → +30
   *  min) and a closing scan (scheduled end → +2 h) — so a person scores `points`
   *  on arriving and again at the end. Needs a start and an end time. */
  party: z.boolean().optional(),
  /** A party's closing scan points, when they differ from the arrival `points`
   *  (e.g. 2 when arriving is worth 1). Unset = the closing scan gives the same
   *  as `points`. Only read when `party` is set. */
  closePoints: z.number().optional(),
}).loose();

export const pricingTierSchema = z.object({
  /** Stable identity for CRDT-safe reordering/editing (Slice 2). Optional — legacy
   *  content predates this field and is lazily backfilled at load (stableItemIds
   *  in server/shared/page-normalization.ts). */
  id: z.string().optional(),
  name: z.string(),
  price: z.coerce.number(),
  currency: z.string().optional(),
  period: z.string().optional(),
  highlighted: z.boolean().optional(),
  features: z.array(z.string()),
  ctaLabel: z.string().optional(),
  // Historically pricing had no type (action was hardcoded to "url").
  ctaType: z.enum(["url", "whatsapp", "scroll-to-section"]).optional(),
  ctaTarget: z.string().optional(),
  // Optional per-tier button style. Unset keeps today's behavior (highlighted →
  // secondary); an explicit style overrides.
  ctaStyle: z.enum(["solid", "outline", "secondary", "gradient"]).optional(),
  /** Per-tier CTA attention-animation override ("Off / Default / On"); absent =
   *  follow the page's `button_animation_default`. Written by PricingEditor via
   *  `pricingTierFromButtonConfig` (src/schemas/button.ts) and read back by
   *  `buttonConfigFromPricingTier` — it MUST be declared here or the strict
   *  parse in `fetchPage` drops it and the toggle silently resets on reload. */
  ctaAnimate: z.enum(["on", "off"]).optional(),
}).loose();

export const customDetailSchema = z.object({
  id: z.string().optional(),
  label: z.string().optional(),
  value: z.string().optional(),
  title: z.string().optional(),
  description: z.string().optional(),
}).loose();

export const alignmentSchema = z.enum(["left", "center", "right"]).optional();
export const blockAlignmentSchema = z.enum(["none", "left", "center", "right"]).optional();

/**
 * Normalized crop focus for a cover-fitted background image: `x`/`y` in 0–1,
 * origin top-left (`{0.5,0.5}` = center). Applied as CSS `object-position` by the
 * shared background renderer so the same point stays framed at any container
 * aspect ratio (see src/lib/public/focal-point.ts). Optional everywhere — an
 * unset value renders dead-center, identical to legacy images.
 */
export const focalPointSchema = z
  .object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
  })
  .optional();

/**
 * One row of the business opening hours (JSON-LD `OpeningHoursSpecification`): a set
 * of weekday names (`Monday`…`Sunday`) sharing the same 24h "HH:MM" `opens`/`closes`.
 * Deliberately loose (`string`s): exported sites render stored JSON raw, and the
 * schema.org builder validates + skips malformed rows instead of failing the page parse.
 */
export const openingHoursRowSchema = z.object({
  id: z.string().optional(),
  days: z.array(z.string()),
  opens: z.string(),
  closes: z.string(),
}).loose();
