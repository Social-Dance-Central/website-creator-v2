import { z } from "zod";
import { sectionSchema, unknownSectionSchema, quarantinedSectionSchema } from "./section";
import { socialLinkSchema, footerLinkSchema, heroSlideSchema, focalPointSchema, openingHoursRowSchema } from "./common";
import { translationSchema } from "./translation";
import { COLOR_TOKENS } from "@shared/color-tokens";
import { APP_PLUGIN_FIELDS, type AppPluginField } from "@shared/app-plugins";

// Color fields are derived from the shared color-token registry (single source
// of truth). The cast preserves the precise `color_*` keys on the inferred Page
// type rather than collapsing them into an index signature.
const colorFields = Object.fromEntries(
  COLOR_TOKENS.map((t) => [t.db, z.string().optional()]),
) as { [K in (typeof COLOR_TOKENS)[number]["db"]]: z.ZodOptional<z.ZodString> };

// App-mode plugin switches (Admin → App mode → Plugins), one optional boolean per
// plugin, derived from the plugin registry (server/shared/app-plugins.ts: what each
// plugin does, its default). Read them through resolveAppPlugins / isPluginEnabled,
// never raw.
const appPluginFields = Object.fromEntries(
  APP_PLUGIN_FIELDS.map((field) => [field, z.boolean().optional()]),
) as { [K in AppPluginField]: z.ZodOptional<z.ZodBoolean> };

/** Length bounds of the app identity fields (the editor inputs use the same numbers). */
export const APP_IDENTITY_MAX = { name: 60, shortName: 30, icon: 2048, color: 64 } as const;

/** Length bound of the https addresses stored on the page (wristband QR, backend, published app). */
export const APP_ADDRESS_MAX = 200;

/**
 * A bounded string that DEGRADES instead of failing. A strict `.max()` would make
 * `pageSchema` (and `lenientPageSchema`, which extends it) reject the WHOLE page when one
 * stored value is too long (a direct DB write, an older client without the UI cap, an
 * import), and a page that fails validation does not load. So an over-long value is cut
 * to `max` characters (`mode: "truncate"`, for free text such as names) or dropped to
 * `undefined` (`mode: "drop"`, for values a cut would corrupt: URLs, colours).
 */
export const degradingString = (max: number, mode: "truncate" | "drop" = "truncate") =>
  z
    .string()
    .transform((value) => {
      const chars = Array.from(value); // by code point: never splits a surrogate pair
      if (chars.length <= max) return value;
      return mode === "truncate" ? chars.slice(0, max).join("") : undefined;
    })
    .optional();

export const pageSchema = z.object({
  // Identity
  id: z.string(),
  owner_id: z.string(),
  version: z.number().int().nonnegative().optional(),
  slug: z.string().optional(),
  title: z.string().optional(),
  tagline: z.string().optional(),
  location_text: z.string().optional(),
  start_date: z.string().optional(),
  end_date: z.string().optional(),
  status: z.string().optional(),
  attributes: z.array(z.string()).optional(),

  // Branding
  logo: z.string().optional(),
  /** Optional logo for the home page hero only; unset → `logo`. Everything else always shows `logo`. */
  hero_logo: z.string().optional(),
  favicon: z.string().optional(),
  banner: z.string().optional(),
  hero_image: z.string().optional(),
  /** Crop focus for hero_image (0–1, top-left origin). Unset → center. */
  hero_image_focal: focalPointSchema,
  /** Optional mobile hero image — renders instead of hero_image below 768px. */
  hero_image_mobile: z.string().optional(),
  /** Crop focus for hero_image_mobile (0–1, top-left origin). Unset → center. */
  hero_image_mobile_focal: focalPointSchema,
  hero_video: z.string().optional(),
  /** What the header video shows: its accessible name, never shown on the page. */
  hero_video_description: z.string().optional(),
  /**
   * Still image shown in place of (or before) the hero video: it is the background
   * on small screens (the video plays only ≥768px to spare mobile data/battery and
   * dodge iOS low-power autoplay blocks), the `poster` painted while the video buffers
   * on a slow connection, and the fallback if the video fails to decode. Unset → the
   * video plays on mobile too and failures fall back to the gradient, as before.
   */
  hero_video_poster: z.string().optional(),
  /** Crop focus for hero_video_poster (0–1, top-left origin). Unset → center. */
  hero_video_poster_focal: focalPointSchema,
  hero_image_alt: z.string().optional(),
  hero_background_type: z.string().optional(),
  /**
   * When true, the hero background (image or video) is pinned to the viewport so it
   * stays put while the page scrolls over it (a fixed/parallax backdrop). Unset/false
   * → the background scrolls away with the hero as before. Uses `position: fixed`
   * (not `background-attachment: fixed`, which iOS ignores), so it also works on iOS.
   */
  hero_background_fixed: z.boolean().optional(),
  /**
   * Posters for the hero carousel, shown in order when `hero_background_type` is
   * "carousel". Each poster is shown whole (never cropped) and the slides rotate;
   * the hero's buttons sit below them and its title stays as screen-reader text.
   */
  hero_slides: z.array(heroSlideSchema).optional(),
  hero_layout: z.enum(["centered", "split", "left", "right", "stacked", "minimal"]).optional(),
  hero_height: z.string().optional(),
  show_hero_section: z.boolean().optional(),
  show_hero_scroll_indicator: z.boolean().optional(),
  hero_scroll_icon: z.enum(["chevron", "chevrons", "arrow", "mouse", "circle"]).optional(),
  show_media_card: z.boolean().optional(),
  show_hero_logo: z.boolean().optional(),
  show_hero_title: z.boolean().optional(),
  show_hero_tagline: z.boolean().optional(),
  show_hero_location: z.boolean().optional(),
  show_hero_dates: z.boolean().optional(),
  hero_blur: z.number().min(0).max(20).optional(),
  hero_overlay_opacity: z.number().optional(),
  hero_shadow_enabled: z.boolean().optional(),
  hero_text_shadow: z.boolean().optional(),
  hero_shadow_intensity: z.string().optional(),
  hero_title_color: z.string().optional(),
  hero_tagline_color: z.string().optional(),
  hero_info_color: z.string().optional(),

  // Colors (derived from the shared color-token registry)
  ...colorFields,

  // Typography
  font_heading: z.string().optional(),
  font_body: z.string().optional(),

  // Animation / Effects
  animation_style: z.string().optional(),
  animation_speed: z.string().optional(),
  cta_animation_type: z.string().optional(),
  // Per-type CTA animations. When unset they fall back to cta_animation_type
  // (which acts as the main CTA animation), then to "pulse-glow".
  floating_cta_animation_type: z.string().optional(),
  bottom_cta_animation_type: z.string().optional(),
  section_animation_type: z.string().optional(),
  // Page-to-page fade on published sites (client-side SPA nav). "relaxing" (800ms,
  // default) | "sharp" (400ms) | "none" (disabled). Consumed only by the exported
  // site's PageTransition; unset = relaxing.
  page_transition: z.enum(["relaxing", "sharp", "none"]).optional(),
  card_border_radius: z.string().optional(),
  card_shadow_intensity: z.string().optional(),
  card_glow_enabled: z.boolean().optional(),
  card_effect_style: z.string().optional(),
  gradient_direction: z.string().optional(),
  button_style: z.string().optional(),
  // Section-button attention animation ("Button Effect Style"): pulse-glow /
  // pulse / bounce / shake / heartbeat / none. Independent of the Main/Footer/
  // Floating CTA effect styles below.
  button_animation_type: z.string().optional(),
  // Whether section buttons animate by default ("on"/"off", default "on"). Only
  // section buttons expose a per-button tri-state override (in section content).
  button_animation_default: z.string().optional(),
  // Dedicated CTA button gradient colors (used when button_style === "gradient").
  // Fall back to the primary / gradientEnd tokens when unset.
  button_gradient_start: z.string().optional(),
  button_gradient_end: z.string().optional(),

  // Main CTA
  main_cta_label: z.string().optional(),
  main_cta_target: z.string().optional(),
  main_cta_type: z.string().optional(),
  // Per-button visual style (solid/outline/secondary/gradient). Unset → falls
  // back to the global button_style.
  main_cta_style: z.string().optional(),

  // Secondary hero CTA (optional second button)
  secondary_cta_label: z.string().optional(),
  secondary_cta_target: z.string().optional(),
  secondary_cta_type: z.string().optional(),
  secondary_cta_style: z.string().optional(),
  // Additional hero CTAs (optional 3rd + 4th buttons). Same shape as the pair
  // above; the hero supports up to 4 buttons total.
  cta3_label: z.string().optional(),
  cta3_target: z.string().optional(),
  cta3_type: z.string().optional(),
  cta3_style: z.string().optional(),
  cta4_label: z.string().optional(),
  cta4_target: z.string().optional(),
  cta4_type: z.string().optional(),
  cta4_style: z.string().optional(),
  // Hero buttons visibility (defaults to shown when absent)
  show_hero_buttons: z.boolean().optional(),

  // Bottom CTA
  show_bottom_cta: z.boolean().optional(),
  bottom_cta_label: z.string().optional(),
  bottom_cta_target: z.string().optional(),
  bottom_cta_type: z.string().optional(),
  // Per-button visual style; unset → falls back to the global button_style.
  bottom_cta_style: z.string().optional(),
  bottom_cta_heading: z.string().optional(),
  bottom_cta_description: z.string().optional(),
  bottom_cta_bg_type: z.string().optional(),
  bottom_cta_bg_color: z.string().optional(),
  bottom_cta_bg_gradient_start: z.string().optional(),
  bottom_cta_bg_gradient_end: z.string().optional(),
  bottom_cta_bg_image: z.string().optional(),
  /** Crop focus for bottom_cta_bg_image (0–1, top-left origin). Unset → center. */
  bottom_cta_bg_focal: focalPointSchema,
  bottom_cta_all_pages: z.boolean().optional(),

  // Floating CTA
  show_floating_cta: z.boolean().optional(),
  floating_cta_label: z.string().optional(),
  floating_cta_target: z.string().optional(),
  floating_cta_type: z.string().optional(),
  // Per-button visual style; unset → falls back to the global button_style.
  floating_cta_style: z.string().optional(),
  floating_cta_all_pages: z.boolean().optional(),
  // Show the button as a round icon: the logo of the network its link goes to
  // (WhatsApp, Instagram…) in place of the label. A link to anything else keeps
  // the label. See buildFloatingCtaProps in lib/public/cta-props.
  floating_cta_social_icon: z.boolean().optional(),

  // Footer / Business
  business_name: z.string().optional(),
  business_tagline: z.string().optional(),
  business_description: z.string().optional(),
  business_email: z.string().optional(),
  business_phone: z.string().optional(),
  business_address: z.string().optional(),
  business_website: z.string().optional(),
  // Local-SEO structured data. All optional; when set they upgrade the JSON-LD
  // Organization block to a LocalBusiness subtype with a full PostalAddress
  // (see src/lib/public/schema-org.ts). `business_type` stores a selector key
  // (BUSINESS_TYPE_OPTIONS), not the raw @type.
  business_type: z.string().optional(),
  business_locality: z.string().optional(),
  business_region: z.string().optional(),
  business_postal_code: z.string().optional(),
  business_country: z.string().optional(),
  /**
   * Business coordinates for the JSON-LD `geo` (GeoCoordinates) block. Stored as the
   * editor's raw text (or a number from imports); `schema-org.ts` emits `geo` only when
   * both parse to finite numbers in range (lat ±90, lng ±180).
   */
  business_latitude: z.union([z.string(), z.number()]).optional(),
  business_longitude: z.union([z.string(), z.number()]).optional(),
  /**
   * Weekly opening hours for the JSON-LD `openingHoursSpecification`. One row = a set
   * of weekdays sharing the same `opens`/`closes` (24h "HH:MM"). Invalid rows are
   * skipped at emit time, not rejected here (exported sites render stored JSON raw).
   */
  business_opening_hours: z.array(openingHoursRowSchema).optional(),
  /** When false, hides the "Powered by Social Dance Central" footer badge. Defaults to shown. */
  show_footer_branding: z.boolean().optional(),
  /** Explicit footer text color. When unset, footer text auto-contrasts against the footer background. */
  color_footer_text: z.string().optional(),

  // Footbar — deep footer personalization (background, spacing, layout, text/borders).
  // All optional; every default matches today's hardcoded footer look exactly (see
  // src/lib/public/footer-style.ts for the concrete mappings).
  footer_bg_type: z.enum(["solid", "gradient", "image"]).optional(),
  footer_gradient_start: z.string().optional(),
  footer_gradient_end: z.string().optional(),
  footer_bg_image: z.string().optional(),
  footer_bg_image_mobile: z.string().optional(),
  /** Crop focus for footer_bg_image (0–1, top-left origin). Unset → center. */
  footer_bg_focal: focalPointSchema,
  footer_overlay_opacity: z.number().optional(),
  footer_padding_y: z.enum(["none", "small", "medium", "large", "xlarge"]).optional(),
  footer_max_width: z.enum(["narrow", "normal", "wide", "full"]).optional(),
  footer_block_gap: z.enum(["tight", "normal", "loose"]).optional(),
  footer_columns: z.enum(["1", "2"]).optional(),
  footer_business_align: z.enum(["left", "center", "right"]).optional(),
  footer_links_align: z.enum(["left", "center", "right"]).optional(),
  footer_social_align: z.enum(["left", "center", "right"]).optional(),
  footer_bottom_align: z.enum(["split", "center", "left"]).optional(),
  footer_heading_size: z.enum(["sm", "md", "lg", "xl"]).optional(),
  footer_body_size: z.enum(["sm", "base"]).optional(),
  footer_link_style: z.enum(["underline", "hover-underline", "plain"]).optional(),
  footer_social_icon_shape: z.enum(["circle", "square", "rounded"]).optional(),
  footer_show_top_border: z.boolean().optional(),
  footer_show_bottom_divider: z.boolean().optional(),

  // SEO
  /** The home page's `<title>`; unset = the headline (`title`). Never shown on the page. */
  home_seo_title: z.string().optional(),
  seo_title: z.string().optional(),
  seo_description: z.string().optional(),
  seo_keywords: z.string().optional(),
  seo_image: z.string().optional(),
  logo_alt: z.string().optional(),
  robots_index: z.boolean().optional(),
  focus_keyword: z.string().optional(),
  canonical_url: z.string().optional(),
  robots_follow: z.boolean().optional(),
  og_title: z.string().optional(),
  og_description: z.string().optional(),
  og_image_alt: z.string().optional(),
  twitter_card_type: z.string().optional(),

  // Privacy
  // Defaults to enabled when absent: the banner shows unless this is explicitly `false`
  // (only admins can set it, via the Advanced panel).
  cookie_consent_enabled: z.boolean().optional(),
  // Optional link to the site's privacy / cookie policy, surfaced in the banner + dialog.
  privacy_policy_url: z.string().optional(),
  // Optional owner override for the first-visit banner body. Falls back to the built-in,
  // language-aware default when unset.
  cookie_banner_text: z.string().optional(),

  // Analytics (PostHog) — admin-only, export-only. Injected into the published index.html;
  // never fires in the editor preview. Requires the cookie banner to be enabled
  // (posthog_enabled is coerced off when cookie_consent_enabled is false).
  posthog_enabled: z.boolean().optional(),
  posthog_api_key: z.string().optional(),
  posthog_api_host: z.string().optional(),
  // Consent posture for the injected analytics. "cookieless-default" (legacy behavior) loads
  // PostHog anonymously (persistence:'memory') and captures before any decision;
  // "consent-first" holds all capture until the visitor accepts. Defaults to
  // "cookieless-default" when absent.
  posthog_consent_mode: z.enum(["cookieless-default", "consent-first"]).optional(),

  // Visitor statistics (Analytics tab → Visitors): the published site sends a cookieless
  // page-view beacon to the stats service (server/stats). On unless this is explicitly
  // `false`; the owner can switch it off. Read only by the export (server/worker/services/webapp-generator.ts).
  visit_stats_enabled: z.boolean().optional(),

  // Marketing (Meta Pixel) — admin-only, export-only. Injected into the published index.html;
  // never fires in the editor preview. Requires the cookie banner to be enabled
  // (meta_pixel_enabled is coerced off when cookie_consent_enabled is false) and only loads
  // once the visitor grants marketing consent.
  meta_pixel_enabled: z.boolean().optional(),
  meta_pixel_id: z.string().optional(),

  // Google tags (GA4 + Google Ads) — admin-only, export-only, gtag.js directly (no GTM). Same
  // consent posture as the Meta Pixel: injected into the published site only, coerced off when
  // cookie_consent_enabled is false, and loaded only once the visitor grants consent (GA4 ←
  // analytics, Ads ← marketing).
  google_tags_enabled: z.boolean().optional(),
  ga4_measurement_id: z.string().optional(), // "G-XXXXXXXXXX"
  google_ads_id: z.string().optional(), // "AW-XXXXXXXXX"
  google_ads_conversion_label: z.string().optional(), // WhatsApp label: "AW-XXXX/<label>"
  google_ads_phone_conversion_label: z.string().optional(), // phone (tel:) label
  // Per-site GA4 lead event names (blank = defaults in DEFAULT_GA4_LEAD_EVENTS,
  // src/lib/google-tags.ts): general lead (every contact click + form submit) and the
  // per-channel WhatsApp / phone leads. Lets a client keep its GA4 key-event names.
  ga4_lead_event: z.string().optional(),
  ga4_lead_whatsapp_event: z.string().optional(),
  ga4_lead_phone_event: z.string().optional(),

  // Content
  sections: z.array(sectionSchema).optional(),
  social_links: z.array(socialLinkSchema).optional(),
  footer_links: z.array(footerLinkSchema).optional(),

  // Metadata
  page_views: z.number().optional(),
  created_at: z.string().optional(),
  updated_at: z.string().optional(),

  // Multi-language
  translations: z.record(z.string(), translationSchema).optional(),
  default_language: z.string().optional(),
  enabled_languages: z.array(z.string()).optional(),
  // Master on/off for the public language picker. Defaults to disabled (opt-in per page);
  // read sites use the `=== true` convention. Gates every switcher render slot.
  enable_language_picker: z.boolean().optional(),
  language_switcher_position: z.string().optional(),
  language_switcher_style: z.string().optional(),
  language_switcher_text_color: z.string().optional(),
  language_switcher_bg_color: z.string().optional(),

  // Navigation
  // Opt-in "Home" link in the navbar (leftmost item) that navigates to the main
  // page — same destination as the logo. Read sites use the `=== true` convention;
  // `home_nav_label` is the editable text (falls back to "Home" when blank).
  show_home_nav_link: z.boolean().optional(),
  home_nav_label: z.string().optional(),
  // App mode: the site behaves like a phone app. The home page renders as a menu
  // of the site's pages (AppMenu) instead of its sections, and the editor preview
  // is locked to the phone viewport. Read sites use the `=== true` convention.
  app_mode: z.boolean().optional(),
  // App-mode look & install settings (Settings tab → App). All optional; defaults
  // live in resolveAppConfig (src/lib/public/app-config.ts).
  app_home_layout: z.enum(["stacked", "overlay"]).optional(),
  app_menu_style: z.enum(["theme", "glass", "outline"]).optional(),
  // Home menu: "all" = every page flattened (default) · "top" = top-level pages only
  // (their sub-pages are listed by a Page menu section on each page).
  app_menu_depth: z.enum(["all", "top"]).optional(),
  app_header_style: z.enum(["app", "site"]).optional(),
  app_footer_style: z.enum(["compact", "full"]).optional(),
  // Compact footer: the button its contact & social links fold into when the row is full
  // ("icons" = the links' icons stacked, default · "contact" = a "Contact" label).
  app_footer_links: z.enum(["icons", "contact"]).optional(),
  // Site-wide despite the `app_` prefix: neon glow on the visible page titles any
  // site can show (Pages → page → Page title).
  app_title_glow: z.boolean().optional(),
  // App-mode plugins (Admin → App mode → Plugins), one switch each; unset = the
  // plugin's default. Derived from the registry (appPluginFields above).
  ...appPluginFields,
  // App mode setting (Admin → App mode, admin-only): phone-only "add to home
  // screen" banner, never on desktop. On by default (unset = on).
  app_install_banner: z.boolean().optional(),
  // Teams & scores (Settings → App layout): hide the scoreboard point numbers —
  // every team shows "-" and the order freezes at the real ranking it had when
  // hiding took effect, so it stops reshuffling before the big reveal. Unset = show.
  app_scores_hidden: z.boolean().optional(),
  // Teams & scores (Settings → App layout): while the points are hidden, this image
  // is shown whole over the middle team card (its "-" stays on top). Unset = no
  // image, just the "-". An over-long URL is dropped, never fatal.
  app_scores_hidden_image: degradingString(2048, "drop"),
  // The team order kept while the points are hidden (team ids, 1st first): the LIVE
  // ranking read from the festival backend when "Hide" was chosen in the editor, so
  // every phone shows the same order on every load. Bad entries are dropped and a
  // malformed value is ignored, never fatal. Unset = freeze at the first render.
  app_scores_hidden_order: z
    .array(z.unknown())
    .transform((ids) => ids.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 128).slice(0, 100))
    .optional()
    .catch(undefined),
  /** The https address printed in wristband QR codes (Notifications tab). */
  app_wristband_url: degradingString(APP_ADDRESS_MAX, "drop"),
  // App backend (Admin → App backend, admin-only): the PUBLIC half of the festival's
  // own Supabase project — URL, anon/publishable key, VAPID public key. All public
  // by design (baked into the published app); the secrets (service key, VAPID
  // private key) are never stored here, only as the app's Railway env vars.
  // Deliberately bounded strings (degradingString "drop": an over-long value is
  // discarded, never fatal), not format refinements: a refine or strict `.max()`
  // failure here would fail BOTH the strict and lenient page parse and the page
  // would not load.
  // Format is enforced where values enter and leave: the Admin UI commits only
  // values that pass @shared/app-backend, and the export bakes only those
  // (resolveAppBackendConfig).
  app_backend_url: degradingString(APP_ADDRESS_MAX, "drop"),
  app_backend_anon_key: degradingString(2048, "drop"),
  app_push_public_key: degradingString(128, "drop"),
  // Https origin of the PUBLISHED festival app (Admin → App backend, admin-only),
  // e.g. https://social.festival.com. The announcement composer sends the
  // organizer's festival access token only here ("Send now" / "Clean"), never to
  // `canonical_url` (editable by any page editor). Bounded string for the same
  // reason as above; parsePublishedAppUrl (@shared/app-backend) enforces
  // "https origin only" where the value is entered and where it is used.
  app_published_url: degradingString(APP_ADDRESS_MAX, "drop"),
  // Https origin the organizer screen (/manage) is served on ALONE, so it installs as its
  // own app next to the attendee app (Admin → App backend, admin-only): server.js sends
  // /manage there. Unset = /manage stays on the site's address. Same bound and format
  // as app_published_url.
  app_manage_url: degradingString(APP_ADDRESS_MAX, "drop"),
  // The Ticket store's own Turso database (Admin → Ticket store, admin-only), e.g.
  // libsql://sdc-tickets-<page>-<org>.turso.io, created by the editor through Turso's
  // Platform API. Not a secret (the token is, and lives only in Railway); baked into
  // server.js, never shipped to the browser. parseTicketDbUrl (@shared/ticket-store)
  // decides what is valid where it is used.
  ticket_db_url: degradingString(APP_ADDRESS_MAX, "drop"),
  // The Ticket store's payments (Admin → Ticket store → Payments, admin-only). "direct" =
  // the organizer's own Stripe account (STRIPE_SECRET_KEY in the site's Railway service);
  // "connect" = the platform's key with this connected account (`acct_…`) and an optional
  // platform fee (percent of the order + fixed cents). The publishable key (`pk_…`) is
  // public: Stripe.js needs it on the page. Validated where used (@shared/ticket-store).
  ticket_stripe_mode: degradingString(16, "drop"),
  ticket_stripe_publishable_key: degradingString(256, "drop"),
  ticket_stripe_account: degradingString(80, "drop"),
  ticket_fee_percent: z.number().min(0).max(100).optional().catch(undefined),
  ticket_fee_fixed: z.number().int().min(0).max(100_000).optional().catch(undefined),
  // Festival time zone (IANA, e.g. "Europe/Madrid") used to schedule bookmark
  // reminders (baked at export, server/shared/reminder-plan.ts) and to pick
  // the schedule's "today"; unset = reminders off, "today" = the visitor's date.
  // Settings → Time zone.
  app_timezone: degradingString(64, "drop"),
  // The installed app's identity. Editable by non-admin editors and baked into the
  // manifest, the iOS meta and the push title, so bounded (APP_IDENTITY_MAX) - but via
  // degradingString, so an over-long stored value never stops the page from loading.
  app_name: degradingString(APP_IDENTITY_MAX.name),
  app_short_name: degradingString(APP_IDENTITY_MAX.shortName),
  // The organizer screen's own installed app (/manage, QR code wristbands plugin): name
  // under its icon; unset = "<home-screen name> Staff" (server/shared/app-identity.ts).
  app_manage_name: degradingString(APP_IDENTITY_MAX.shortName),
  app_icon: degradingString(APP_IDENTITY_MAX.icon, "drop"),
  app_theme_color: degradingString(APP_IDENTITY_MAX.color, "drop"),
  // Background of the installed app's launch (splash) screen; unset = the page background.
  app_splash_color: degradingString(APP_IDENTITY_MAX.color, "drop"),
  // Full-stage background image for the standalone /podium big-screen reveal (Teams &
  // scores). Unset = a dark gradient. An over-long URL is dropped, never fatal.
  app_podium_background: degradingString(2048, "drop"),
  // Opt-in: every dropdown also lists its parent page as the FIRST option, under the
  // parent's own name (visitors rarely click the parent label itself).
  nav_dropdown_parent_link: z.boolean().optional(),

  // Navbar personalisation (Branding → Navbar). All optional; every field has a
  // back-compatible default in buildNavbarProps (src/lib/public/navbar-config.ts)
  // so a page with none of these set renders exactly as before. Nav Background /
  // Text colours stay in the colour registry (color_nav / color_nav_text); the
  // hex fields here are navbar-only extras (hover / CTA / progress) kept out of the
  // registry to stay purely additive.
  // Layout & sizing
  // Desktop arrangement of logo / links / CTA. Defaults to "left" (logo left,
  // links + CTA right) in buildNavbarProps so unset pages render as before.
  // Mobile always collapses to the logo-left + hamburger row regardless of this.
  nav_layout: z.enum(["left", "split", "centered", "stacked"]).optional(),
  nav_sticky: z.boolean().optional(),
  nav_background_opacity: z.number().min(0).max(100).optional(),
  nav_height: z.enum(["compact", "normal", "tall"]).optional(),
  nav_logo_height: z.number().min(16).max(128).optional(),
  nav_show_border: z.boolean().optional(),
  nav_width: z.enum(["contained", "full"]).optional(),
  // CTA button (navbar-only call-to-action; type/target resolve via cta-link).
  nav_show_cta: z.boolean().optional(),
  nav_cta_label: z.string().optional(),
  nav_cta_target: z.string().optional(),
  nav_cta_type: z.string().optional(),
  nav_cta_style: z.enum(["solid", "outline"]).optional(),
  // Nav typography (navbar-specific; the Typography section still owns the site
  // heading/body fonts). `nav_font` is an optional family override — blank inherits
  // the body font.
  nav_font: z.string().optional(),
  nav_link_weight: z.enum(["normal", "medium", "semibold", "bold"]).optional(),
  nav_link_size: z.number().min(11).max(24).optional(),
  nav_link_uppercase: z.boolean().optional(),
  nav_link_letter_spacing: z.number().min(0).max(4).optional(),
  nav_show_progress: z.boolean().optional(),
  // Navbar colours (link hover, CTA bg/text, progress) are colour-token registry
  // fields — declared via `...colorFields` above as color_nav_hover / color_nav_cta
  // / color_nav_cta_text / color_nav_progress — so they participate in
  // EffectiveColors, theme-vars, and colour presets. Not repeated here.

  // GitHub
  github_repo_name: z.string().optional(),
});

/**
 * Lenient variant of {@link pageSchema} used only by the editor's load-time
 * recovery path (see `fetchPage`): a section whose `content` no longer matches
 * its strict content schema is carried through as an {@link unknownSectionSchema}
 * shape, and a section that fails even that is preserved verbatim as a
 * {@link quarantinedSectionSchema} blob — instead of nulling the entire page.
 * `translations` are likewise loosened to a passthrough record so a single
 * malformed translation override (invalid under the strict `translationSchema`)
 * can never null the page; it is kept verbatim and round-trips on the next save.
 *
 * The quarantined shape is listed FIRST in the union so a section carrying the
 * `__quarantined` flag keeps its flag + raw payload (a later member could
 * otherwise match and strip them). The renderer/editor read section content
 * defensively, so every degraded section still renders.
 */
export const lenientPageSchema = pageSchema.extend({
  sections: z
    .array(quarantinedSectionSchema.or(sectionSchema).or(unknownSectionSchema))
    .optional(),
  translations: z.record(z.string(), z.unknown()).optional(),
});
