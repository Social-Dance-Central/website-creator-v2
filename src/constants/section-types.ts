/**
 * @file section-types.ts
 * @description The section-type registry: the `SECTION_TYPE` value map,
 * `SectionTypeConfig` shape, `SECTION_TYPES` (icon/label/description/category
 * per type) and the `sectionTypesByCategory` grouping that drives the
 * add/change-section content pickers. `sectionTypeIcon.ts` derives its icon
 * union from `SECTION_TYPES`, so a new type here should also get an icon.
 */
import type { AppPluginId } from "@shared/app-plugins";

export const SECTION_TYPE = {
  ABOUT: "about",
  HIGHLIGHTS: "highlights",
  INFO: "info",
  ATTRIBUTES: "attributes",
  TESTIMONIALS: "testimonials",
  BLOG: "blog",
  COUNTDOWN: "countdown",
  IMAGE: "image",
  VIDEO: "video",
  DOWNLOADS: "downloads",
  LINKS: "links",
  BUTTON: "button",
  ENHANCED_GALLERY: "enhanced_gallery",
  LOCATION: "location",
  DETAILS: "details",
  PRICING: "pricing",
  FORM: "form",
  TICKET_TAILOR: "ticket_tailor",
  HTML_BLOCK: "html_block",
  SCRIPT: "script",
  SHORTCODE: "shortcode",
  HERO: "hero",
  SCHEDULE: "schedule",
  TEAMS: "teams",
  SESSION_LIST: "session_list",
  PAGE_MENU: "page_menu",
  STORE: "store",
  APP_HIGHLIGHT: "app_highlight",
  SPOTIFY: "spotify",
  POLL: "poll",
  SURVEY: "survey",
  TICKET_STORE: "ticket_store",
  IMAGE_CAROUSEL: "image_carousel",
  CLASS_SCHEDULE: "class_schedule",
  // section-scaffold:type-constant
  EMPTY: "empty",
  // Page node. Structural-only "section" that carries the navigation fields for a
  // page/subpage/submenu/hidden node and renders nothing. Managed in the Pages tab,
  // NOT the Sections tab — deliberately absent from SECTION_TYPES[] below so it never
  // appears in the add-section content picker.
  METADATA: "metadata",
} as const;

export type SectionTypeValue = (typeof SECTION_TYPE)[keyof typeof SECTION_TYPE];

export const SECTION_CATEGORY = {
  CONTENT: "content",
  MEDIA: "media",
  VENUE: "venue",
  COMMERCE: "commerce",
  EMBED: "embed",
  LAYOUT: "layout",
} as const;

export interface SectionTypeConfig {
  value: SectionTypeValue;
  label: string;
  icon: string;
  description: string;
  category: (typeof SECTION_CATEGORY)[keyof typeof SECTION_CATEGORY];
  /**
   * When true, the type is hidden from the add/change-section pickers (which iterate
   * sectionTypesByCategory) but stays in SECTION_TYPES so existing sections of this
   * type keep rendering, editing, and resolving their icon/label. Use for legacy types
   * we no longer want users to create.
   */
  deprecated?: boolean;
  /**
   * When true, the type is offered by the add/change-section pickers only on pages in
   * app mode (festival-app features such as the schedule). Existing sections of the type
   * stay in the editor if app mode is later turned off, but render nothing on the site
   * or in the preview until it is turned back on (owner decision 2026-10-31; see
   * {@link sectionTypeRenders}).
   */
  appModeOnly?: boolean;
  /**
   * The plugin (Admin → Plugins) that owns the type: it is offered — and renders —
   * only while that plugin is on. Implies app mode unless the plugin works
   * `everywhere` (Store).
   */
  plugin?: AppPluginId;
}

/**
 * `as const satisfies` (rather than a plain `SectionTypeConfig[]` annotation) so the
 * `icon` strings keep their literal types. `sectionTypeIcon.ts` derives its
 * `SectionIconName` union from them, which makes its ICON_MAP compile-time
 * exhaustive — a new section type whose icon is missing from the map is a type
 * error instead of a silent FileText fallback.
 */
export const SECTION_TYPES = [
  { value: "about", label: "About", icon: "FileText", description: "Rich text content", category: "content" },
  { value: "highlights", label: "Highlights", icon: "Star", description: "Key points list", category: "content" },
  { value: "info", label: "FAQ", icon: "HelpCircle", description: "Accordion Q&A", category: "content" },
  { value: "attributes", label: "Features", icon: "Tags", description: "Feature badges", category: "content" },
  { value: "testimonials", label: "Testimonials", icon: "Quote", description: "Customer reviews", category: "content" },
  { value: "blog", label: "Blog", icon: "Newspaper", description: "Blog posts grid", category: "content" },
  { value: "countdown", label: "Countdown", icon: "Timer", description: "Event countdown timer", category: "content" },
  { value: "image", label: "Image", icon: "Frame", description: "Single image", category: "media" },
  { value: "video", label: "Video", icon: "Video", description: "YouTube/Vimeo/Upload", category: "media" },
  { value: "downloads", label: "Downloads", icon: "Download", description: "Downloadable files", category: "media" },
  { value: "links", label: "Links", icon: "Link2", description: "Button links", category: "media" },
  { value: "button", label: "Button", icon: "MousePointerClick", description: "Single CTA button", category: "media" },
  { value: "enhanced_gallery", label: "Enhanced Gallery", icon: "Sparkles", description: "Premium photo gallery", category: "media" },
  { value: "location", label: "Location", icon: "MapPin", description: "Venue info", category: "venue" },
  { value: "details", label: "Details", icon: "ListChecks", description: "Styles, instructors", category: "venue" },
  { value: "pricing", label: "Pricing", icon: "DollarSign", description: "Pricing tiers", category: "commerce" },
  { value: "form", label: "Contact Form", icon: "Mail", description: "Collect inquiries", category: "commerce" },
  { value: "ticket_tailor", label: "TicketTailor", icon: "Ticket", description: "Ticket sales widget", category: "commerce" },
  { value: "html_block", label: "HTML Block", icon: "Code", description: "Custom HTML", category: "embed" },
  { value: "script", label: "Script", icon: "Terminal", description: "Third-party scripts", category: "embed" },
  { value: "shortcode", label: "Shortcode", icon: "Brackets", description: "Embed shortcodes", category: "embed" },
  { value: "hero", label: "Hero", icon: "Presentation", description: "Hero banner (no extra H1)", category: "layout" },
  { value: "empty", label: "Empty Card", icon: "SquareDashed", description: "Blank borderless spacer for alignment", category: "layout" },
  { value: "schedule", label: "Schedule", icon: "CalendarDays", description: "Festival timetable by day and room", category: "content", appModeOnly: true },
  { value: "teams", label: "Teams", icon: "Shield", description: "Team cards from your schedule", category: "content", appModeOnly: true, plugin: "teams" },
  { value: "session_list", label: "Session list", icon: "ListChecks", description: "Sessions picked from your schedule", category: "content", appModeOnly: true },
  { value: "page_menu", label: "Page menu", icon: "LayoutList", description: "Buttons to sub-pages", category: "layout", appModeOnly: true },
  { value: "store", label: "Store", icon: "ShoppingBag", description: "Products, basket and checkout", category: "commerce", plugin: "store" },
  { value: "app_highlight", label: "Highlight", icon: "Sparkle", description: "Logo or special button under the points", category: "layout", appModeOnly: true },
  { value: "spotify", label: "Spotify", icon: "Music", description: "Embed a Spotify playlist, album or track", category: "embed" },
  { value: "poll", label: "Points pool", icon: "Vote", description: "Signed-in attendees answer and earn points", category: "content", appModeOnly: true },
  { value: "survey", label: "Survey", icon: "ClipboardList", description: "Step-by-step questionnaire; each submission earns its team points", category: "content", appModeOnly: true },
  { value: "ticket_store", label: "Ticket store", icon: "Ticket", description: "Sell your own tickets, paid with Stripe on the page", category: "commerce", plugin: "tickets" },
  { value: "image_carousel", label: "Image carousel", icon: "GalleryHorizontal", description: "Moving strip of photos or posters", category: "media" },
  { value: "class_schedule", label: "Weekly classes", icon: "CalendarClock", description: "Class timetable by weekday, typed in or read from Bueno", category: "content" },
  // section-scaffold:type-config
] as const satisfies readonly SectionTypeConfig[];

/**
 * Widened view of {@link SECTION_TYPES}. The `as const` literal type above drops the
 * *optional* fields not every entry sets (`deprecated`, `appModeOnly`, `plugin`), so read those through this
 * alias; read `SECTION_TYPES` when you need the literal `value`/`icon` unions.
 */
export const SECTION_TYPE_CONFIGS: readonly SectionTypeConfig[] = SECTION_TYPES;

/**
 * The types the add/change-section pickers offer, grouped by category. Deprecated types
 * are never offered (they stay in SECTION_TYPES for existing sections); app-mode-only
 * types (festival features) are offered only when the page is in app mode, and
 * plugin-owned types only when their plugin is on too (`enabledPlugins(page)`,
 * which is always empty outside app mode).
 */
export function sectionTypesByCategory(
  appMode: boolean,
  plugins: ReadonlySet<AppPluginId> = new Set(),
): Record<string, SectionTypeConfig[]> {
  return SECTION_TYPE_CONFIGS
    .filter((s) => !s.deprecated && (appMode || !s.appModeOnly) && (!s.plugin || plugins.has(s.plugin)))
    .reduce<Record<string, SectionTypeConfig[]>>((acc, s) => {
      const key = s.category;
      if (!acc[key]) acc[key] = [];
      acc[key].push(s);
      return acc;
    }, {});
}

/**
 * Whether a stored section of `type` renders (published site and editor preview).
 * App-mode-only types render nothing while app mode is off — schedule, session list
 * and page menu included, until the owner decides to bring them to regular sites —
 * and plugin-owned types (teams) only while their plugin is on. Unknown types render.
 * `plugins` is `enabledPlugins(page)` (always empty outside app mode).
 */
export function sectionTypeRenders(
  type: string,
  appMode: boolean,
  plugins: ReadonlySet<AppPluginId>,
): boolean {
  const config = SECTION_TYPE_CONFIGS.find((s) => s.value === type);
  if (!config) return true;
  if (config.appModeOnly && !appMode) return false;
  return !config.plugin || plugins.has(config.plugin);
}

