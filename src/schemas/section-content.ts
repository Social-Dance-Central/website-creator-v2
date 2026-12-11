import { z } from "zod";
import type { SectionTypeValue } from "@/constants/section-types";
import {
  alignmentSchema,
  blockAlignmentSchema,
  attributeItemSchema,
  customDetailSchema,
  downloadFileSchema,
  faqItemSchema,
  formFieldSchema,
  galleryImageSchema,
  highlightItemSchema,
  linkItemSchema,
  pricingTierSchema,
  spamProtectionSchema,
  testimonialItemSchema,
  scheduleDaySchema,
  scheduleRoomSchema,
  scheduleCategorySchema,
  scheduleLevelSchema,
  scheduleSessionSchema,
  scheduleTeamSchema,
  scheduleArtistSchema,
  sessionListItemSchema,
} from "./common";

export const aboutContentSchema = z.object({
  text: z.string().optional(),
  title: z.string().optional(),
  alignment: alignmentSchema,
}).loose();

export const highlightsContentSchema = z.object({
  highlights: z.array(highlightItemSchema).optional(),
  highlightsDisplayMode: z.enum(["grid", "lines"]).optional(),
  highlightsAlignment: alignmentSchema,
  title: z.string().optional(),
  alignment: alignmentSchema,
}).loose();

export const infoContentSchema = z.object({
  items: z.array(faqItemSchema).optional(),
  title: z.string().optional(),
  alignment: alignmentSchema,
}).loose();

export const attributesContentSchema = z.object({
  attributes: z.array(attributeItemSchema).optional(),
  title: z.string().optional(),
  alignment: alignmentSchema,
  /** Reveal the labels one-by-one (staggered entrance) as the section scrolls into view. */
  revealStagger: z.boolean().optional(),
}).loose();

export const testimonialsContentSchema = z.object({
  testimonials: z.array(testimonialItemSchema).optional(),
  title: z.string().optional(),
  alignment: alignmentSchema,
}).loose();

export const blogContentSchema = z.object({
  blogLayout: z.enum(["grid", "list", "featured"]).optional(),
  postCount: z.number().optional(),
  showViewAll: z.boolean().optional(),
  title: z.string().optional(),
  alignment: alignmentSchema,
}).loose();

export const countdownContentSchema = z.object({
  countdownTargetDate: z.string().optional(),
  countdownTargetTime: z.string().optional(),
  countdownTimezone: z.string().optional(),
  countdownExpiredText: z.string().optional(),
  countdownStyle: z.enum(["cards", "simple", "flip", "minimal", "circles", "underline"]).optional(),
  countdownAlignment: alignmentSchema,
  // When explicitly false, the seconds unit is hidden. Unset/true = seconds shown.
  countdownShowSeconds: z.boolean().optional(),
  title: z.string().optional(),
  alignment: alignmentSchema,
}).loose();

export const imageContentSchema = z.object({
  image: z.string().optional(),
  caption: z.string().optional(),
  // Faded (70% opacity) caption look. Unset = faded, the original default; false =
  // full strength so colours picked in the rich-text caption show as chosen.
  captionFaded: z.boolean().optional(),
  altText: z.string().optional(),
  title: z.string().optional(),
  alignment: alignmentSchema,
  // Optional on-click link (mirrors the Button section's link model).
  linkType: z.enum(["url", "whatsapp", "scroll-to-section"]).optional(),
  linkTarget: z.string().optional(),
}).loose();

export const videoContentSchema = z.object({
  videoType: z.string().optional(),
  videoUrl: z.string().optional(),
  caption: z.string().optional(),
  title: z.string().optional(),
  alignment: alignmentSchema,
}).loose();

export const downloadsContentSchema = z.object({
  files: z.array(downloadFileSchema).optional(),
  title: z.string().optional(),
  alignment: alignmentSchema,
}).loose();

export const linksContentSchema = z.object({
  links: z.array(linkItemSchema).optional(),
  title: z.string().optional(),
  alignment: alignmentSchema,
}).loose();

export const buttonContentSchema = z.object({
  buttonLabel: z.string().optional(),
  buttonType: z.enum(["url", "whatsapp", "scroll-to-section"]).optional(),
  buttonTarget: z.string().optional(),
  buttonAlignment: z.enum(["left", "center", "right"]).optional(),
  buttonStyle: z.enum(["solid", "outline", "secondary", "gradient"]).optional(),
  buttonSubtitle: z.string().optional(),
  /** Per-button attention-animation override ("Off / Default / On"); absent =
   *  follow the page's `button_animation_default`. Written by
   *  `buttonConfigToButtonSection` and read by `buttonConfigFromButtonSection`
   *  (src/schemas/button.ts). Declared explicitly rather than relying on the
   *  `.loose()` below so the field is discoverable and typed. */
  buttonAnimate: z.enum(["on", "off"]).optional(),
  title: z.string().optional(),
  alignment: alignmentSchema,
}).loose();

export const enhancedGalleryContentSchema = z.object({
  enhancedGalleryImages: z.array(galleryImageSchema).optional(),
  enhancedGalleryLayout: z.enum(["strip", "masonry", "grid", "justified"]).optional(),
  enhancedGalleryColumns: z.union([z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).optional(),
  enhancedGalleryGap: z.enum(["tight", "normal", "wide"]).optional(),
  enhancedGalleryHoverEffect: z.enum(["zoom", "lift", "glow", "overlay"]).optional(),
  enhancedGalleryOverlayText: z.string().optional(),
  enhancedGalleryBorderEnabled: z.boolean().optional(),
  enhancedGalleryBorderColor: z.string().optional(),
  enhancedGalleryGlowEnabled: z.boolean().optional(),
  enhancedGalleryGlowColor: z.string().optional(),
  enhancedGalleryRoundness: z.enum(["none", "sm", "md", "lg", "full"]).optional(),
  enhancedGalleryShowCaptions: z.boolean().optional(),
  enhancedGalleryImageFit: z.enum(["cover", "contain", "portrait"]).optional(),
  title: z.string().optional(),
  alignment: alignmentSchema,
}).loose();

export const locationContentSchema = z.object({
  venueName: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  country: z.string().optional(),
  title: z.string().optional(),
  alignment: alignmentSchema,
}).loose();

export const detailsContentSchema = z.object({
  danceStyles: z.array(z.string()).optional(),
  instructors: z.array(z.string()).optional(),
  djs: z.array(z.string()).optional(),
  dressCode: z.string().optional(),
  customDetails: z.array(customDetailSchema).optional(),
  title: z.string().optional(),
  alignment: alignmentSchema,
}).loose();

export const pricingContentSchema = z.object({
  tiers: z.array(pricingTierSchema).optional(),
  // Columns-per-row is 2/3/4 in the editor, but legacy/bulk-built pages can carry
  // an out-of-range value (e.g. 1). The renderer already normalizes anything that
  // isn't 2/4 to 3 (pricingConfiguredColumns), so tolerate a bad stored value by
  // catching it to 3 rather than failing the whole page's load-time validation.
  pricingColumns: z.union([z.literal(2), z.literal(3), z.literal(4)]).catch(3).optional(),
  title: z.string().optional(),
  alignment: alignmentSchema,
}).loose();

export const formContentSchema = z.object({
  formTitle: z.string().optional(),
  formDescription: z.string().optional(),
  fields: z.array(formFieldSchema).optional(),
  submitLabel: z.string().optional(),
  successMessage: z.string().optional(),
  /** Label of the "submit another response" button shown after a successful send. */
  resetLabel: z.string().optional(),
  notificationEmail: z.union([z.email(), z.literal("")]).optional(),
  emailSubject: z.string().optional(),
  spamProtection: spamProtectionSchema.optional(),
  title: z.string().optional(),
  alignment: alignmentSchema,
}).loose();

export const ticketTailorContentSchema = z.object({
  ticketTailorShortcode: z.string().optional(),
  ticketTailorAlignment: blockAlignmentSchema,
  title: z.string().optional(),
  alignment: alignmentSchema,
}).loose();

export const htmlBlockContentSchema = z.object({
  htmlContent: z.string().optional(),
  htmlBlockAlignment: blockAlignmentSchema,
  title: z.string().optional(),
  alignment: alignmentSchema,
}).loose();

export const scriptContentSchema = z.object({
  scriptContent: z.string().optional(),
  scriptAlignment: blockAlignmentSchema,
  title: z.string().optional(),
  alignment: alignmentSchema,
}).loose();

export const shortcodeContentSchema = z.object({
  shortcodeContent: z.string().optional(),
  shortcodeAlignment: blockAlignmentSchema,
  title: z.string().optional(),
  alignment: alignmentSchema,
}).loose();

/**
 * Hero section content. Mirrors the page-level hero surface (same `hero_*` /
 * `main_cta_*` field names as the Page schema) so the renderer can build a
 * synthetic Page with a plain spread. All optional — an unset field just falls
 * back to the hero renderer's own defaults. Unlike the page hero, this renders
 * its title at a configurable, non-h1 level so subpages keep a single canonical
 * <h1> (SEO-safe).
 *
 * No hero-background fields (image/video/overlay/blur) and no bottom-shadow
 * divider: the section's own SectionWrapper background is the backdrop and its
 * own divider controls handle section transitions, so the hero's background and
 * shadow layers are suppressed (see HeroBlockSection).
 */
export const heroContentSchema = z.object({
  title: z.string().optional(),
  tagline: z.string().optional(),
  location_text: z.string().optional(),
  start_date: z.string().optional(),
  end_date: z.string().optional(),
  hero_layout: z.enum(["centered", "split", "left", "right", "stacked", "minimal"]).optional(),
  hero_height: z.enum(["full", "large", "medium", "small"]).optional(),
  show_hero_scroll_indicator: z.boolean().optional(),
  hero_scroll_icon: z.enum(["chevron", "chevrons", "arrow", "mouse", "circle"]).optional(),
  hero_title_color: z.string().optional(),
  hero_tagline_color: z.string().optional(),
  hero_info_color: z.string().optional(),
  show_hero_logo: z.boolean().optional(),
  show_hero_title: z.boolean().optional(),
  show_hero_tagline: z.boolean().optional(),
  show_hero_location: z.boolean().optional(),
  show_hero_dates: z.boolean().optional(),
  show_hero_buttons: z.boolean().optional(),
  main_cta_label: z.string().optional(),
  main_cta_type: z.string().optional(),
  main_cta_target: z.string().optional(),
  main_cta_style: z.string().optional(),
  secondary_cta_label: z.string().optional(),
  secondary_cta_type: z.string().optional(),
  secondary_cta_target: z.string().optional(),
  secondary_cta_style: z.string().optional(),
  // Optional 3rd + 4th hero buttons (up to 4 total).
  cta3_label: z.string().optional(),
  cta3_type: z.string().optional(),
  cta3_target: z.string().optional(),
  cta3_style: z.string().optional(),
  cta4_label: z.string().optional(),
  cta4_type: z.string().optional(),
  cta4_target: z.string().optional(),
  cta4_style: z.string().optional(),
}).loose();

/**
 * Festival-app schedule. Edited in the editor's Schedule tab (app mode); also
 * the shared festival data later sections (teams, session lists) read from.
 * Sessions are a flat list keyed to a day by `dayId` so each one merges
 * independently in the collaborative doc.
 */
export const scheduleContentSchema = z.object({
  days: z.array(scheduleDaySchema).optional(),
  rooms: z.array(scheduleRoomSchema).optional(),
  categories: z.array(scheduleCategorySchema).optional(),
  /** Levels: badge on the card + the public Level filter (original app's "Open Level", "Intermediate"…). */
  levels: z.array(scheduleLevelSchema).optional(),
  sessions: z.array(scheduleSessionSchema).optional(),
  teams: z.array(scheduleTeamSchema).optional(),
  /** Artist photos matched to sessions by name (session cards show the upper half). */
  artists: z.array(scheduleArtistSchema).optional(),
  /** Room label for sessions spanning every room (default "Main Room"). */
  all_rooms_label: z.string().optional(),
  /** Category legend pinned to the bottom (default on). */
  show_legend: z.boolean().optional(),
  /** Level + category filter dropdowns above the grid (default on; each shows only when it has options). */
  show_filters: z.boolean().optional(),
  /** "My schedule" bookmarks (default on): stored on the visitor's device, and synced to the
   *  festival project's `bookmarks` table when Notifications reminders or Accounts are on. */
  enable_bookmarks: z.boolean().optional(),
  /** Legacy team glow switch, ignored: team halos and the pulsing emblem always show. */
  team_glow: z.boolean().optional(),
  /** Competition logo shown under the app-home scoreboard (Teams & scores plugin). */
  competition_logo: z.string().optional(),
  /** Alt text for the competition logo (default: the page tagline). */
  competition_logo_alt: z.string().optional(),
}).loose();

/** Festival app: one card per team of the page's schedule (see scheduleContentSchema). */
export const teamsContentSchema = z.object({
  /** List each team's own sessions on its card (default on). */
  show_sessions: z.boolean().optional(),
}).loose();

/** Festival app: an ordered list of schedule sessions, team rows and headings
 *  (e.g. a Battles page), read from the page's schedule. */
export const sessionListContentSchema = z.object({
  entries: z.array(sessionListItemSchema).optional(),
}).loose();

/** Buttons linking to a page's sub-pages (see buildPageMenuItems in src/components/public/navigation/build-nav-items.ts). */
export const pageMenuContentSchema = z.object({
  /** Which pages to list: "" = this page's sub-pages (default), "__top__" = the
   *  site's top-level pages, otherwise a page node's section id. */
  source: z.string().optional(),
  /** Button look: theme (site CTA style) · glass · outline. Default theme. */
  menu_style: z.enum(["theme", "glass", "outline"]).optional(),
}).loose();

// Store plugin (server/shared/store-catalog.ts owns the shapes and the import):
// a snapshot of products imported from The Role Rotation Store. Published sites
// render it as is; the editor refreshes it from the shop.
const storeImageSchema = z.object({ src: z.string(), thumb: z.string(), alt: z.string() });
const storeVariantSchema = z.object({
  id: z.number().int(),
  values: z.array(z.string()),
  price: z.number().int().nonnegative(),
  inStock: z.boolean(),
  image: storeImageSchema.optional(),
});
export const storeProductSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  label: z.string(),
  group: z.string(),
  url: z.string(),
  images: z.array(storeImageSchema),
  options: z.array(z.object({ name: z.string(), values: z.array(z.string()) })),
  variants: z.array(storeVariantSchema),
});
export const storeCurrencySchema = z.object({
  code: z.string(),
  prefix: z.string(),
  suffix: z.string(),
  minorUnit: z.number().int().min(0).max(4),
  decimalSeparator: z.string(),
  thousandSeparator: z.string(),
});

export const storeContentSchema = z.object({
  /** Short intro under the section title. */
  text: z.string().optional(),
  store_products: z.array(storeProductSchema).optional(),
  store_currency: storeCurrencySchema.optional(),
  /** ISO time of the last import/refresh from the shop. */
  store_updated_at: z.string().optional(),
}).loose();

/** One Highlight button: where it goes, its text, and optional custom HTML + CSS
 *  that replace the default look (see src/lib/public/app-highlight.ts). */
export const appHighlightButtonSchema = z.object({
  id: z.string(),
  /** Editor-only name ("Tickets 2027"). */
  name: z.string().optional(),
  /** The default button's text, and the link's accessible name with custom code. */
  label: z.string().optional(),
  /** "url" or "scroll-to-section" (a page or section id), as in LinkTargetField. */
  link_type: z.string().optional(),
  link: z.string().optional(),
  html: z.string().optional(),
  css: z.string().optional(),
}).loose();

/** Festival app: the spot under the points on the app's home. Shows the buttons
 *  whose ids are in `active` (up to two; older pages hold one id as a string),
 *  or the logo when none is. */
export const appHighlightContentSchema = z.object({
  logo: z.string().optional(),
  logo_alt: z.string().optional(),
  active: z.union([z.string(), z.array(z.string())]).optional(),
  buttons: z.array(appHighlightButtonSchema).optional(),
}).loose();

export const spotifyContentSchema = z.object({
  /** A Spotify share URL, URI, or pasted embed code (playlist, album, track, artist, show or episode). */
  spotifyUrl: z.string().optional(),
  /** Player height preset. compact ≈ 152px (header row), standard ≈ 352px, tall ≈ 500px (more tracks visible). */
  spotifySize: z.enum(["compact", "standard", "tall"]).optional(),
  /** Player shade: "light" = Spotify's default (lighter grey), "dark" = `?theme=0` (near-black). */
  spotifyTheme: z.enum(["dark", "light"]).optional(),
  spotifyAlignment: blockAlignmentSchema,
  title: z.string().optional(),
  alignment: alignmentSchema,
}).loose();

/** A per-team points override on a pool option: members of `team` earn `points` for
 *  choosing it instead of the option's base points (e.g. Eledancers earn 2). */
export const pollTeamBonusSchema = z.object({
  team: z.string(),
  points: z.number().int().min(0).max(1000),
}).loose();

/** One option on a points-pool quiz: a stable slug (the stored answer key, never changed
 *  once attendees have answered), the label shown to them, the base `points` a correct
 *  answer earns (0 = a wrong option), and optional per-team bonuses. The weights are
 *  published to the festival backend, which enforces them AND keeps them off the client,
 *  so the app never reveals which option is correct. */
export const pollOptionSchema = z.object({
  /** Stable slug stored as poll_votes.option_id / pool_options.option_id, e.g. "y2020". */
  id: z.string(),
  /** The option's shown text, e.g. "2020". */
  label: z.string().optional(),
  /** Base points a correct answer earns (0–1000; 0 = a wrong option). */
  points: z.number().int().min(0).max(1000).optional(),
  /** Per-team overrides of the base points (e.g. Eledancers earn 2). */
  team_bonuses: z.array(pollTeamBonusSchema).optional(),
  /** Vote questions: the team whose members may NOT pick this option (their own team's
   *  entry), e.g. "Spinvokers". Enforced by the festival backend. */
  team: z.string().optional(),
}).loose();

/** Festival app: a points-pool quiz section (formerly the "Name the mascot" poll). A
 *  signed-in attendee account that has linked a pass answers; a CORRECT answer adds points
 *  to their profile — the same ledger a workshop scan writes to — and locks, while a wrong
 *  answer earns nothing and lets them try again. Points can depend on the attendee's team.
 *  The weights are published to the festival backend so the server enforces them. */
export const pollContentSchema = z.object({
  /** Stable slug stored as poll_votes.poll_id / pool_options.poll_id, e.g. "name-the-mascot". */
  poll_id: z.string().optional(),
  /** The question shown above the options. */
  question: z.string().optional(),
  title: z.string().optional(),
  options: z.array(pollOptionSchema).optional(),
  /** "choice" (default): a quiz — pick one of `options`, points for the right one.
   *  "text": a free-text answer, sent anonymously to the organizer (/manage Stats).
   *  "vote": pick a favourite (changeable; never your own team's option, see `team`);
   *  counts show in /manage Stats. Free text and votes earn `text_points`. */
  answer_type: z.enum(["choice", "text", "vote"]).optional(),
  /** Points a free-text answer or a vote earns (0–1000; default 1 for free text, 0 for a vote). */
  text_points: z.number().int().min(0).max(1000).optional(),
  /** Placeholder of the free-text box. */
  placeholder: z.string().optional(),
  /** Shown to the attendee once they have answered (right or wrong). Kept server-side
   *  (festival backend pool_questions) and stripped from the published bundle, since it
   *  often gives the answer away. */
  explanation: z.string().optional(),
  alignment: alignmentSchema,
}).loose();

/** One survey choice / matrix row: a stable id (the stored answer key) and its label. */
const surveyChoiceSchema = z.object({
  id: z.string(),
  label: z.string().optional(),
  other: z.boolean().optional(),
}).loose();

const surveyQuestionSchema = z.object({
  id: z.string(),
  type: z.enum(["single", "multiple", "rating", "matrix", "nps", "text"]).optional(),
  label: z.string().optional(),
  help: z.string().optional(),
  required: z.boolean().optional(),
  options: z.array(surveyChoiceSchema).optional(),
  max: z.number().optional(),
  items: z.array(surveyChoiceSchema).optional(),
  scale: z.string().optional(),
  low_label: z.string().optional(),
  high_label: z.string().optional(),
  allow_na: z.boolean().optional(),
  show_if: z.object({ question: z.string(), any_of: z.array(z.string()) }).loose().optional(),
  placeholder: z.string().optional(),
}).loose();

/**
 * App-only survey (festival schema 39): an introduction, steps of questions shown one at a
 * time, a closing message. `survey_id` is the stable key the backend stores submissions
 * under; `points` is what one submission earns the attendee's team (default 1) and `open`
 * whether it accepts answers — both published to the backend on Publish (src/lib/public/survey.ts).
 */
export const surveyContentSchema = z.object({
  survey_id: z.string().optional(),
  title: z.string().optional(),
  intro: z.string().optional(),
  closing_title: z.string().optional(),
  closing: z.string().optional(),
  reward_note: z.string().optional(),
  start_label: z.string().optional(),
  submit_label: z.string().optional(),
  points: z.number().optional(),
  open: z.boolean().optional(),
  steps: z.array(z.object({
    id: z.string(),
    title: z.string().optional(),
    intro: z.string().optional(),
    questions: z.array(surveyQuestionSchema).optional(),
  }).loose()).optional(),
  alignment: alignmentSchema,
}).loose();

// Ticket store plugin: the passes a section sells (prices in the currency's smallest unit),
// the dance roles a holder picks from and the ticket email template. server/shared/ticket-store.ts
// turns them into the config server.js bakes (buildTicketStoreServerConfig); the published
// section parses them by hand (src/lib/public/ticket-store.ts).
export const ticketPassSchema = z.object({
  /** Stable id (tickets keep it as store_pass_id; capacity counts by it). */
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  /** Cents. */
  price: z.number(),
  /** The pass kind the door sees, e.g. "Full". */
  pass_kind: z.string().optional(),
  /** Seats to sell; unset = unlimited. */
  capacity: z.number().nullable().optional(),
  /** Seats the web may sell (passes paid in cash don't count); unset = only `capacity`. */
  online_capacity: z.number().nullable().optional(),
  sold_out: z.boolean().optional(),
});
export const ticketStoreContentSchema = z.object({
  text: z.string().optional(),
  title: z.string().optional(),
  alignment: alignmentSchema,
  /** The event's name in the ticket email ({{event}}) and on the Stripe checkout lines; unset = the site name. */
  ticket_event_name: z.string().optional(),
  ticket_currency: z.string().optional(),
  ticket_passes: z.array(ticketPassSchema).optional(),
  ticket_roles: z.array(z.string()).optional(),
  ticket_ask_holder_email: z.boolean().optional(),
  /** "I accept the terms and conditions" box before paying; `ticket_terms_url` = the terms page (https or a site path). */
  ticket_terms: z.boolean().optional(),
  ticket_terms_url: z.string().optional(),
  /** "Tickets are non-refundable, only transferable" box before paying; the URL = the transfer/refund policy page. */
  ticket_non_refundable: z.boolean().optional(),
  ticket_non_refundable_url: z.string().optional(),
  ticket_max_tickets: z.number().optional(),
  /** "Pass fees on to buyers": each paid ticket adds a booking fee of percent + fixed (cents). */
  ticket_pass_fees: z.boolean().optional(),
  ticket_booking_fee_percent: z.number().optional(),
  ticket_booking_fee_fixed: z.number().optional(),
  ticket_email_subject: z.string().optional(),
  ticket_email_body: z.string().optional(),
  ticket_email_from_name: z.string().optional(),
  /** The sender address of every ticket email (sales and free passes); unset = the site's default sender. */
  ticket_email_from_email: z.string().optional(),
  ticket_email_reply_to: z.string().optional(),
  /** #rrggbb: the ticket colour: the section's icons and Pay button, and the email's pass bands and highlights; unset = the site's main colour. */
  ticket_email_color: z.string().optional(),
  /** #rrggbb of the fields in Stripe's payment form; unset = automatic (the colour behind the form, tinted like the section's fields). */
  ticket_form_field_color: z.string().optional(),
  /** The band behind the email's logo: a card background (`card_*` shape, no video); unset = the
   *  theme default (the site's background), or solid when only the older `ticket_email_logo_bg` is set. */
  ticket_email_logo_background_type: z.enum(["default", "transparent", "solid", "gradient", "image"]).optional(),
  ticket_email_logo_background_color: z.string().optional(),
  ticket_email_logo_gradient_start: z.string().optional(),
  ticket_email_logo_gradient_end: z.string().optional(),
  ticket_email_logo_background_image: z.string().optional(),
  ticket_email_logo_background_image_focal: z.object({ x: z.number(), y: z.number() }).optional(),
  ticket_email_logo_overlay_opacity: z.number().optional(),
  /** #rrggbb behind the logo, from before the type existed (#865): read as solid. */
  ticket_email_logo_bg: z.string().optional(),
  /** The email's logo; unset = the site's logo. */
  ticket_email_logo: z.string().optional(),
  /** The event's dates/place in the email ("12 – 14 Jun 2027", "Sala X, Madrid"); unset = the hero's. */
  ticket_email_dates: z.string().optional(),
  ticket_email_location: z.string().optional(),
  /** Show a banner image under the logo; unset = logo only. */
  ticket_email_banner: z.boolean().optional(),
  /** The banner image when the banner is on; unset = the site's share image. */
  ticket_email_banner_image: z.string().optional(),
}).loose();

/** One photo of an Image carousel: a gallery image plus an optional link (as on the Image section). */
export const carouselImageSchema = galleryImageSchema.extend({
  /** "url" | "whatsapp" | "scroll-to-section"; unset = no link (the photo opens larger). */
  linkType: z.string().optional(),
  linkTarget: z.string().optional(),
}).loose();

/**
 * Image carousel: a strip of photos that moves sideways. Every setting is optional; an
 * absent one renders with `CAROUSEL_DEFAULTS` (`src/lib/public/image-carousel.ts`), and
 * the numbers are clamped to `CAROUSEL_LIMITS` when read.
 */
export const imageCarouselContentSchema = z.object({
  carouselImages: z.array(carouselImageSchema).optional(),
  /** "steps" = one photo at a time; "continuous" = a constant glide. */
  carouselMovement: z.enum(["steps", "continuous"]).optional(),
  /** "whole" = each photo whole at one shared height; "tiles" = equal cropped tiles. */
  carouselImageFit: z.enum(["whole", "tiles"]).optional(),
  /** Tile shape when `carouselImageFit` is "tiles". */
  carouselTileShape: z.enum(["portrait", "square", "landscape"]).optional(),
  /** Seconds per photo. */
  carouselInterval: z.number().optional(),
  /** Which way the photos travel. */
  carouselDirection: z.enum(["left", "right"]).optional(),
  /** Strip height in px on desktop / on phones. */
  carouselHeight: z.number().optional(),
  carouselHeightMobile: z.number().optional(),
  /** Space between photos in px. */
  carouselGap: z.number().optional(),
  carouselRoundness: z.enum(["none", "sm", "md", "lg"]).optional(),
  carouselShowArrows: z.boolean().optional(),
  carouselAutoplay: z.boolean().optional(),
  carouselPauseOnHover: z.boolean().optional(),
}).loose();

/** One class typed by hand in a Weekly classes section; it repeats every week. */
export const weeklyClassSchema = z.object({
  id: z.string(),
  /** ISO weekday, 1 = Monday … 7 = Sunday. */
  weekday: z.number().optional(),
  /** "HH:MM". */
  start: z.string().optional(),
  end: z.string().optional(),
  title: z.string().optional(),
  style: z.string().optional(),
  level: z.string().optional(),
  type: z.string().optional(),
  /** Names separated by commas or "&". */
  teachers: z.string().optional(),
  venue: z.string().optional(),
  room: z.string().optional(),
  description: z.string().optional(),
  /** Booking link. */
  url: z.string().optional(),
}).loose();

/** Weekly classes: a timetable by weekday, typed by hand or read from a school's Bueno account. */
export const classScheduleContentSchema = z.object({
  /** Unset = "manual". */
  class_source: z.enum(["manual", "bueno"]).optional(),
  /** What the editor pasted: the school's number or any of its bueno.nu links. */
  bueno_school_id: z.string().optional(),
  classes: z.array(weeklyClassSchema).optional(),
  /** Filter dropdowns above the timetable; unset = on. */
  class_show_filters: z.boolean().optional(),
  /** Export only: the weeks baked at publish (`withClassSnapshots`); never saved by the editor. */
  class_snapshot: z.unknown().optional(),
}).loose();

// section-scaffold:content-schema
/**
 * "empty" = the deliberate blank/spacer section type (see EMPTY in
 * src/constants/section-types.ts — "Blank borderless spacer for alignment").
 * Unlike every other content schema, this one is INTENTIONALLY NOT
 * `.loose()`: an empty section is defined as carrying zero content, so
 * `pageSchema.parse` stripping any stray/legacy keys out of its `content` on
 * every read is the correct behavior, not a bug. (`changeSectionType` in
 * src/store/editor-store.ts already resets `content` to `{}` in-memory when a
 * section is switched to "empty", so this schema is a second, read-time
 * enforcement of the same invariant — not the mechanism that causes the reset.)
 * Do not "fix" this to `.loose()`.
 */
export const emptyContentSchema = z.object({});

/**
 * Metadata section = a "page node". It stores its structural role entirely in the
 * base navigation fields (`navigation_mode` / `page_slug` / `parent_section_id` /
 * `hidden_location` / `hidden_parent_id`) and its display name in `label`, so the
 * "kind" (main/sub-page/submenu/hidden) is derived, never stored here. This content
 * bag only holds what has no home in the base fields: optional per-subpage SEO and an
 * optional nav-label override. `.loose()` (like heroContentSchema) so a legacy
 * content section that gets auto-adopted into a page node never fails validation on
 * its pre-existing content, and future page-node fields round-trip without a schema bump.
 */
export const metadataContentSchema = z.object({
  /** Master opt-in for per-page ("Advanced") SEO. When falsy the sub-page ignores
   *  its own seo_title / seo_description / noindex and falls back to the site-wide
   *  ("main") SEO. Legacy pages (flag absent) are treated as enabled when any
   *  override is already set — see isAdvancedSeoEnabled in lib/public/subpage-head. */
  advanced_seo: z.boolean().optional(),
  seo_title: z.string().optional(),
  seo_description: z.string().optional(),
  seo_image: z.string().optional(),
  nav_label: z.string().optional(),
  /** External-link page node (`navigation_mode: "external"`): the absolute URL the
   *  navbar item points at. Rendered as a plain `<a href>` in the nav — never a
   *  route — so it needs no page_slug. Empty → the item is skipped in the navbar. */
  external_url: z.string().optional(),
  /** External-link page node: open the destination in a new tab. Defaults to true
   *  (matches Footer Links); set false to navigate in the same tab. */
  external_new_tab: z.boolean().optional(),
  /** When true, the page hides the site navigation header (campaign landings). */
  hide_nav: z.boolean().optional(),
  /** When true, the page hides the footer (campaign landings). */
  hide_footer: z.boolean().optional(),
  /** Render the page's label as a visible title. Site-wide: unset = shown in app mode, hidden on websites (showsPageTitle). */
  show_page_title: z.boolean().optional(),
  /** Optional subtitle shown under the visible page title (see show_page_title). */
  page_subtitle: z.string().optional(),
  /** When true, this sub-page emits <meta name="robots" content="noindex"> (only on
   *  its own route) and is dropped from sitemap.xml (campaign/ads landings). */
  noindex: z.boolean().optional(),
  /** Per-page canonical override. When set (and Advanced SEO is on), this exact
   *  absolute URL is emitted verbatim as the page's <link rel="canonical"> / og:url,
   *  bypassing the site-wide `canonical_url` base + slug derivation. Used to keep one
   *  page canonical to a specific URL (e.g. a cross-domain duplicate). Blank falls back
   *  to the derived canonical — see resolveSubPageCanonical in lib/public/subpage-head. */
  canonical_url: z.string().optional(),
  /** "Event details": this page is about one event. Published only as that page's
   *  schema.org Event (lib/public/event-page-schema), never as visible text. Dates are
   *  `YYYY-MM-DD` and times `HH:MM`, both local to the venue; the price is as typed. */
  event_enabled: z.boolean().optional(),
  event_name: z.string().optional(),
  event_start_date: z.string().optional(),
  event_start_time: z.string().optional(),
  event_end_date: z.string().optional(),
  event_end_time: z.string().optional(),
  event_venue: z.string().optional(),
  event_street: z.string().optional(),
  event_postal_code: z.string().optional(),
  event_city: z.string().optional(),
  event_country: z.string().optional(),
  event_price: z.string().optional(),
  event_currency: z.string().optional(),
  event_ticket_url: z.string().optional(),
  /** Master opt-in for a per-sub-page floating CTA button. When true, this page
   *  renders its OWN floating button (from the floating_cta_* fields below) instead
   *  of the site-wide one, with its own visibility (floating_cta_show) — independent
   *  of the site `show_floating_cta` / `floating_cta_all_pages` gate. When falsy the
   *  page inherits the site-wide floating button and gate (unchanged behaviour). */
  floating_cta_override: z.boolean().optional(),
  /** Per-page show/hide for the overridden floating button. Defaults to shown when
   *  the override is on; set false to suppress the floating button on this page only. */
  floating_cta_show: z.boolean().optional(),
  /** Overridden floating-button label (translatable — merged per-language via
   *  getTranslatedPage). Blank falls back to the site floating / main CTA label. */
  floating_cta_label: z.string().optional(),
  /** Overridden action type (scroll-to-section / url / whatsapp / …). */
  floating_cta_type: z.string().optional(),
  /** Overridden link target (translatable). */
  floating_cta_target: z.string().optional(),
  /** Overridden visual style (solid/outline/secondary/gradient). Unset → site default. */
  floating_cta_style: z.string().optional(),
  /** Overridden "show as a social network icon" switch. Unset → site default. */
  floating_cta_social_icon: z.boolean().optional(),
}).loose();

/** @internal the per-type content schema registry; tests iterate it (every type is covered, strict clone, malformed-content render). */
export const sectionContentSchemaMap: Record<SectionTypeValue, z.ZodType> = {
  about: aboutContentSchema,
  highlights: highlightsContentSchema,
  info: infoContentSchema,
  attributes: attributesContentSchema,
  testimonials: testimonialsContentSchema,
  blog: blogContentSchema,
  countdown: countdownContentSchema,
  image: imageContentSchema,
  video: videoContentSchema,
  downloads: downloadsContentSchema,
  links: linksContentSchema,
  button: buttonContentSchema,
  enhanced_gallery: enhancedGalleryContentSchema,
  location: locationContentSchema,
  details: detailsContentSchema,
  pricing: pricingContentSchema,
  form: formContentSchema,
  ticket_tailor: ticketTailorContentSchema,
  html_block: htmlBlockContentSchema,
  script: scriptContentSchema,
  shortcode: shortcodeContentSchema,
  hero: heroContentSchema,
  schedule: scheduleContentSchema,
  teams: teamsContentSchema,
  session_list: sessionListContentSchema,
  page_menu: pageMenuContentSchema,
  store: storeContentSchema,
  app_highlight: appHighlightContentSchema,
  spotify: spotifyContentSchema,
  poll: pollContentSchema,
  survey: surveyContentSchema,
  ticket_store: ticketStoreContentSchema,
  image_carousel: imageCarouselContentSchema,
  class_schedule: classScheduleContentSchema,
  // section-scaffold:content-map
  empty: emptyContentSchema,
  metadata: metadataContentSchema,
} as const;
