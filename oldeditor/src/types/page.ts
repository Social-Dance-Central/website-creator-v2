/**
 * Page and section type definitions for the Social Dance Central platform.
 * These interfaces define the complete data structure for pages, sections,
 * and their associated content, styling, and metadata.
 */

/**
 * Social media platform link displayed in the footer.
 * Supports any platform with a custom URL.
 */
export interface SocialLink {
  /** Platform identifier (e.g., "facebook", "instagram", "twitter") */
  platform: string;
  /** Full URL to the social media profile */
  url: string;
}

/**
 * Custom navigation link for the footer section.
 * Can link to external URLs or internal page sections.
 */
export interface FooterLink {
  /** Display text for the link */
  label: string;
  /** Link type: "url" for external links, "internal" for section navigation */
  type: "url" | "internal";
  /** URL for external links, or section slug for internal links */
  target: string;
}

/**
 * Gallery image with optional SEO metadata.
 * Supports alt text and captions for accessibility and search optimization.
 */
export interface GalleryImage {
  /** Image URL (from Supabase Storage or external) */
  url: string;
  /** Alt text for accessibility and SEO */
  altText?: string;
  /** Optional caption displayed below the image */
  caption?: string;
  /** Natural width of the image in pixels */
  width?: number;
  /** Natural height of the image in pixels */
  height?: number;
}

/**
 * Downloadable file with display metadata.
 * Used in the Downloads section for sharing PDFs, documents, etc.
 */
export interface DownloadFile {
  /** File URL (from Supabase Storage) */
  url: string;
  /** Display name shown to users */
  name: string;
  /** Original filename with extension */
  fileName: string;
  /** File size in bytes */
  fileSize?: number;
  /** MIME type or file extension */
  fileType?: string;
  /** Optional description of the file contents */
  description?: string;
}

/**
 * Polymorphic content interface for all section types.
 * Each section type uses a subset of these fields based on its functionality.
 * This design allows flexible content storage while maintaining type safety.
 */
export interface SectionContent {
  // About section
  /** Rich text content (HTML) for about/text sections */
  text?: string;
  
  // Location section
  /** Name of the venue */
  venueName?: string;
  /** Street address */
  address?: string;
  /** City name */
  city?: string;
  /** Country name */
  country?: string;
  
  // Highlights section
  /** List of highlight items with rich text and optional icon */
  highlights?: Array<{ text: string; icon?: string }>;
  /** Display mode for highlights: grid or stacked lines */
  highlightsDisplayMode?: "grid" | "lines";
  /** Horizontal alignment for highlights section */
  highlightsAlignment?: "left" | "center" | "right";
  
  // Details section
  /** List of dance styles offered */
  danceStyles?: string[];
  /** List of instructor names */
  instructors?: string[];
  /** List of DJ names */
  djs?: string[];
  /** Dress code description */
  dressCode?: string;
  /** Custom label-value pairs for additional details (accepts both editor and canonical formats) */
  customDetails?: Array<{ label?: string; value?: string; title?: string; description?: string }>;
  
  /** Generic alignment for section content */
  alignment?: "left" | "center" | "right";
  
  // Gallery section
  /** Gallery images (supports legacy string[] or GalleryImage[] format) */
  images?: string[] | GalleryImage[];
  
  // Links section
  /** External or internal links with optional hero display */
  links?: Array<{ label: string; target: string; type: string; showInHero?: boolean }>;
  
  // Info/FAQ section
  /** Accordion items with title and content */
  items?: Array<{ title: string; content: string }>;
  
  // Attributes section
  /** Feature badges with optional icons and links */
  attributes?: Array<{ label: string; icon?: string; url?: string }>;
  
  // Shared fields
  /** Section title override */
  title?: string;
  
  // HTML Block section
  /** Raw HTML content for custom embeds */
  htmlContent?: string;
  /** Horizontal alignment for HTML block content */
  htmlBlockAlignment?: "none" | "left" | "center" | "right";
  
  // Script section
  /** JavaScript code for custom functionality */
  scriptContent?: string;
  /** Horizontal alignment for script content */
  scriptAlignment?: "none" | "left" | "center" | "right";
  
  // Video section
  /** Video source type (e.g., "youtube", "vimeo", "upload") */
  videoType?: string;
  /** Video URL or embed code */
  videoUrl?: string;
  
  // Image section
  /** Caption for single image display */
  caption?: string;
  /** Single image URL */
  image?: string;
  /** Alt text for single image */
  altText?: string;
  
  // Testimonials section
  /** Customer testimonials with author info and rating */
  testimonials?: Array<{ quote: string; author?: string; authorName?: string; authorTitle?: string; photo?: string; authorImage?: string; rating?: number }>;
  
  // Pricing section
  /** Pricing tiers with features and CTA */
  tiers?: Array<{ name: string; price: number; currency?: string; period?: string; highlighted?: boolean; features: string[]; ctaLabel?: string; ctaTarget?: string }>;
  
  // Form section
  /** Form title displayed above fields */
  formTitle?: string;
  /** Form description/instructions */
  formDescription?: string;
  /** Form field definitions */
  fields?: Array<{
    /** Unique identifier for the field */
    id: string;
    /** Display label for the field */
    label: string;
    /** Input type */
    type: "text" | "email" | "phone" | "textarea" | "select" | "date" | "checkbox" | "file";
    /** Whether the field is required */
    required?: boolean;
    /** Options for select/checkbox fields */
    options?: string[];
    /** Accepted file types for file upload fields */
    acceptedFileTypes?: string;
  }>;
  /** Submit button text */
  submitLabel?: string;
  /** Message shown after successful submission */
  successMessage?: string;
  /** Email address for form notifications */
  notificationEmail?: string;
  /** Subject line for notification emails */
  emailSubject?: string;
  /** Spam protection settings for form section */
  spamProtection?: {
    enableHoneypot?: boolean;
    enableTimeCheck?: boolean;
    minimumTime?: number;
    maxSubmissionsPerHour?: number;
  };
  
  // Downloads section
  /** List of downloadable files */
  files?: DownloadFile[];
  
  // Blog section
  /** Layout style for blog post display */
  blogLayout?: "grid" | "list" | "featured";
  /** Number of posts to display */
  postCount?: number;
  /** Whether to show "View All" link to full blog */
  showViewAll?: boolean;
  
  // Button section
  /** Button display text */
  buttonLabel?: string;
  /** Button action type */
  buttonType?: "url" | "whatsapp" | "scroll";
  /** Button target (URL, phone number, or section ID) */
  buttonTarget?: string;
  /** Horizontal alignment of the button */
  buttonAlignment?: "left" | "center" | "right";
  /** Visual style variant */
  buttonStyle?: "primary" | "outline" | "secondary";
  /** Optional subtitle below button */
  buttonSubtitle?: string;
  
  // TicketTailor section
  /** TicketTailor shortcode like [tt-event id="xxx" organizer="yyy"] */
  ticketTailorShortcode?: string;
  /** Horizontal alignment for TicketTailor widget ("none" = original layout) */
  ticketTailorAlignment?: "none" | "left" | "center" | "right";
  
  // Shortcode section
  /** Shortcode or embed content */
  shortcodeContent?: string;
  /** Horizontal alignment for shortcode content ("none" = original layout) */
  shortcodeAlignment?: "none" | "left" | "center" | "right";

  // Enhanced Gallery section
  /** Images for the enhanced gallery */
  enhancedGalleryImages?: GalleryImage[];
  /** Layout mode: horizontal strip, masonry, grid, or justified rows */
  enhancedGalleryLayout?: "strip" | "masonry" | "grid" | "justified";
  /** Number of columns (grid/masonry modes) */
  enhancedGalleryColumns?: 2 | 3 | 4 | 5;
  /** Gap between images */
  enhancedGalleryGap?: "tight" | "normal" | "wide";
  /** Hover effect style */
  enhancedGalleryHoverEffect?: "zoom" | "lift" | "glow" | "overlay";
  /** Text shown on hover overlay */
  enhancedGalleryOverlayText?: string;
  /** Whether to show a border around images */
  enhancedGalleryBorderEnabled?: boolean;
  /** Custom border color (defaults to theme primary) */
  enhancedGalleryBorderColor?: string;
  /** Whether to show glow effect */
  enhancedGalleryGlowEnabled?: boolean;
  /** Custom glow color (defaults to theme glow) */
  enhancedGalleryGlowColor?: string;
  /** Image corner roundness */
  enhancedGalleryRoundness?: "none" | "sm" | "md" | "lg" | "full";
  /** Whether to show captions below images */
  enhancedGalleryShowCaptions?: boolean;
  /** How images fill their container */
  enhancedGalleryImageFit?: "cover" | "contain";

  // Countdown section
  /** Target date for countdown (ISO date string, e.g., "2026-03-15") */
  countdownTargetDate?: string;
  /** Target time for countdown (e.g., "18:00") */
  countdownTargetTime?: string;
  /** Message displayed when countdown expires */
  countdownExpiredText?: string;
  /** Visual style of countdown display */
  countdownStyle?: "cards" | "simple" | "flip" | "minimal" | "circles" | "underline";
  /** Horizontal alignment of countdown */
  countdownAlignment?: "left" | "center" | "right";
}

/**
 * Page section with type, layout, background, and navigation configuration.
 * Sections are the building blocks of the page, supporting 14+ content types
 * with flexible styling and hierarchical navigation options.
 */
export interface Section {
  /** Unique section identifier (timestamp-based) */
  id: number;
  /** Section type determining content structure and rendering */
  type: string;
  /** Display label used in navigation and editor */
  label: string;
  /** Optional description for editor context */
  description?: string;
  /** Visibility toggle */
  show: boolean;
  /** Order in the section list (lower = higher) */
  sort_order: number;
  /** Layout style: full-width, card, or half-width card */
  layout: "card" | "card-half" | "full-width";
  /** Card chrome style: default shows border/shadow/bg, borderless removes them */
  card_style?: "default" | "borderless";
  /** Horizontal alignment for section title and subtitle */
  title_alignment?: "left" | "center" | "right";
  /** Custom color for section title (HEX) */
  title_color?: string;
  /** Custom color for section subtitle (HEX) */
  subtitle_color?: string;

  // Background customization
  /** Background type: default (inherits), solid color, gradient, image, or video */
  background_type?: "default" | "solid" | "gradient" | "image" | "video";
  /** Solid background color (HEX or HSL) */
  background_color?: string;
  /** Gradient start color */
  gradient_start?: string;
  /** Gradient end color */
  gradient_end?: string;
  /** Background image URL */
  background_image?: string;
  /** Background video URL */
  background_video?: string;
  /** Overlay opacity for image/video backgrounds (0-100) */
  overlay_opacity?: number;
  
  /** Section content data (structure varies by type) */
  content: SectionContent;
  
  // Navigation options
  /** How this section appears in navigation */
  navigation_mode?: "menu" | "submenu" | "page" | "hidden";
  /** Parent section ID for submenu items */
  parent_section_id?: number;
  /** URL slug for separate page sections */
  page_slug?: string;
  
  // Hidden section location options
  /** Where hidden sections should display */
  hidden_location?: "main" | "page" | "parent";
  /** Parent section ID for hidden sections displayed on parent page */
  hidden_parent_id?: number;
  
  // Divider options
  /** Divider style at section bottom */
  divider_type?: string;
  /** Custom divider color (or "auto" for next section bg) */
  divider_color?: string;
  /** Divider visual intensity */
  divider_intensity?: "subtle" | "normal" | "strong";
}

/**
 * Content fields that can be translated to other languages.
 * This subset of Page fields represents user-facing text content.
 */
export interface TranslatablePageContent {
  title?: string;
  tagline?: string;
  location_text?: string;
  main_cta_label?: string;
  bottom_cta_heading?: string;
  bottom_cta_description?: string;
  bottom_cta_label?: string;
  floating_cta_label?: string;
  business_name?: string;
  business_description?: string;
  business_address?: string;
  seo_title?: string;
  seo_description?: string;
  og_title?: string;
  og_description?: string;
  /** Translated sections content (keyed by section ID), with optional label/description overrides */
  sections?: Record<string, Partial<SectionContent> & { label?: string; description?: string }>;
}

/**
 * Complete page configuration including hero, branding, colors, SEO, sections, and footer.
 * This is the main data structure stored in the database and used throughout the application.
 */
export interface Page {
  /** Unique page identifier (UUID) */
  id: string;
  /** Owner's user ID from Supabase Auth */
  owner_id: string;
  /** Page title displayed in hero and browser tab */
  title: string;
  /** Tagline displayed below title in hero */
  tagline?: string;
  /** Location text displayed in hero */
  location_text?: string;
  /** Event/content start date */
  start_date?: string;
  /** Event/content end date */
  end_date?: string;
  /** Publication status */
  status?: "draft" | "published";
  /** Page-level feature attributes/badges */
  attributes?: Array<{ label: string; icon?: string; url?: string }>;
  
  // Branding
  /** Logo image URL */
  logo?: string;
  /** Favicon URL */
  favicon?: string;
  /** Banner/OG image URL */
  banner?: string;
  /** Hero background image URL */
  hero_image?: string;
  /** Hero background video URL */
  hero_video?: string;
  /** Hero background type */
  hero_background_type?: "image" | "video";
  /** Hero layout variation */
  hero_layout?: "centered" | "split" | "left" | "right" | "stacked" | "minimal";
  /** Hero section height */
  hero_height?: "full" | "large" | "medium" | "small";
  /** Whether to show media card in split layouts */
  show_media_card?: boolean;
  /** Whether to show logo in hero section (in addition to navbar) */
  show_hero_logo?: boolean;
  /** Whether to visually show title in hero (content remains in DOM for SEO) */
  show_hero_title?: boolean;
  /** Whether to visually show tagline in hero (content remains in DOM for SEO) */
  show_hero_tagline?: boolean;
  /** Whether to visually show location in hero (content remains in DOM for SEO) */
  show_hero_location?: boolean;
  /** Whether to visually show dates in hero (content remains in DOM for SEO) */
  show_hero_dates?: boolean;
  /** Background blur amount (0-20px) */
  hero_blur?: number;
  /** Hero overlay opacity (0-100%) */
  hero_overlay_opacity?: number;
  /** Whether to show the hero bottom shadow/gradient divider */
  hero_shadow_enabled?: boolean;
  /** Hero shadow divider intensity */
  hero_shadow_intensity?: "subtle" | "normal" | "strong";
  
  // Colors (all support HEX or HSL format)
  /** Primary brand color */
  color_primary?: string;
  /** Secondary color for secondary buttons and UI elements */
  color_secondary?: string;
  /** Accent color for highlights */
  color_accent?: string;
  /** Main background color */
  color_background?: string;
  /** Gradient end color */
  color_gradient_end?: string;
  /** Primary text color */
  color_text?: string;
  /** Card background color */
  color_card_background?: string;
  /** Secondary/muted text color */
  color_secondary_text?: string;
  /** Hero overlay color */
  color_hero_overlay?: string;
  /** Button text color */
  color_button_text?: string;
  /** Link text color */
  color_link?: string;
  /** Footer background color */
  color_footer_background?: string;
  /** Glow effect color */
  color_glow?: string;
  /** Border color */
  color_border?: string;
  
  // Typography
  /** Heading font family */
  font_heading?: string;
  /** Body text font family */
  font_body?: string;
  
  // Animation & Effects
  /** Global animation style (none, subtle, normal, dramatic) */
  animation_style?: string;
  /** Animation speed (slow, normal, fast) */
  animation_speed?: string;
  /** CTA button animation type */
  cta_animation_type?: string;
  /** Section entrance animation type */
  section_animation_type?: string;
  /** Card corner radius */
  card_border_radius?: string;
  /** Card shadow intensity (legacy, use card_effect_style instead) */
  card_shadow_intensity?: string;
  /** Whether card glow effect is enabled (legacy, use card_effect_style instead) */
  card_glow_enabled?: boolean;
  /** Unified card effect style: shadow or glow with intensity */
  card_effect_style?: 'none' | 'shadow-subtle' | 'shadow-medium' | 'shadow-strong' | 'glow-subtle' | 'glow-medium' | 'glow-strong';
  /** Background gradient direction */
  gradient_direction?: string;
  /** Button visual style */
  button_style?: string;
  
  // Main CTA (hero button)
  /** Main CTA button label */
  main_cta_label?: string;
  /** Main CTA target (URL, phone, or section) */
  main_cta_target?: string;
  /** Main CTA action type */
  main_cta_type?: "whatsapp" | "url" | "scroll-to-section";
  
  // Bottom CTA section
  /** Whether to show bottom CTA section */
  show_bottom_cta?: boolean;
  /** Bottom CTA button label */
  bottom_cta_label?: string;
  /** Bottom CTA target */
  bottom_cta_target?: string;
  /** Bottom CTA action type */
  bottom_cta_type?: string;
  /** Bottom CTA heading text */
  bottom_cta_heading?: string;
  /** Bottom CTA description text */
  bottom_cta_description?: string;
  /** Bottom CTA background type */
  bottom_cta_bg_type?: string;
  /** Bottom CTA solid background color */
  bottom_cta_bg_color?: string;
  /** Bottom CTA gradient start color */
  bottom_cta_bg_gradient_start?: string;
  /** Bottom CTA gradient end color */
  bottom_cta_bg_gradient_end?: string;
  /** Bottom CTA background image URL */
  bottom_cta_bg_image?: string;
  /** When true, Bottom CTA section also renders on sub-pages. Requires show_bottom_cta. */
  bottom_cta_all_pages?: boolean;

  // Floating CTA button
  /** Whether to show floating CTA button */
  show_floating_cta?: boolean;
  /** Floating CTA button label */
  floating_cta_label?: string;
  /** Floating CTA target */
  floating_cta_target?: string;
  /** Floating CTA action type */
  floating_cta_type?: string;
  /** When true, Floating CTA also renders on sub-pages. Requires show_floating_cta. */
  floating_cta_all_pages?: boolean;
  
  // Footer business info
  /** Business/organization name */
  business_name?: string;
  /** Business description */
  business_description?: string;
  /** Business street address */
  business_address?: string;
  /** Contact email */
  business_email?: string;
  /** Contact phone */
  business_phone?: string;
  /** Business website URL */
  business_website?: string;
  
  // SEO settings
  /** SEO title (browser tab, search results) */
  seo_title?: string;
  /** SEO meta description */
  seo_description?: string;
  /** Primary SEO keyword */
  focus_keyword?: string;
  /** Canonical URL for duplicate content prevention */
  canonical_url?: string;
  /** Whether search engines should index this page */
  robots_index?: boolean;
  /** Whether search engines should follow links */
  robots_follow?: boolean;
  /** Open Graph title for social sharing */
  og_title?: string;
  /** Open Graph description */
  og_description?: string;
  /** Open Graph image URL */
  og_image?: string;
  /** Open Graph image alt text */
  og_image_alt?: string;
  /** Twitter card type */
  twitter_card_type?: string;
  /** Hero image alt text for SEO */
  hero_image_alt?: string;
  /** Logo alt text for SEO */
  logo_alt?: string;
  
  // Sections & Social
  /** Page sections array */
  sections?: Section[];
  /** Child pages for hierarchical navigation (populated by export generator) */
  child_pages?: Array<{
    id: number;
    slug: string;
    title: string;
    label: string;
    section: Section;
  }>;
  /** Social media links for footer */
  social_links?: SocialLink[];
  /** Custom footer navigation links */
  footer_links?: FooterLink[];
  
  // Metadata
  /** Total page views count */
  page_views?: number;
  /** Page creation timestamp */
  created_at?: string;
  /** Last update timestamp */
  updated_at?: string;
  
  // Multi-language support
  /** Translated content per locale code (e.g., { "es": { title: "...", tagline: "..." } }) */
  translations?: Record<string, Partial<TranslatablePageContent>>;
  /** Primary content language ISO code (e.g., "en", "es", "pt") */
  default_language?: string;
  /** Array of enabled language ISO codes */
  enabled_languages?: string[];
  
  // Language Switcher customization
  /** Position of the language switcher on the page */
  language_switcher_position?: "navbar" | "hero" | "floating" | "footer" | "hidden";
  /** Display style of the language switcher */
  language_switcher_style?: "dropdown" | "flags-only" | "full-names" | "compact";
  /** Custom text color for the language switcher */
  language_switcher_text_color?: string;
  /** Custom background color for the language switcher */
  language_switcher_bg_color?: string;
  
  // GitHub Integration
  /** GitHub repository name for website publishing */
  github_repo_name?: string;
}

/**
 * Computed color values after applying branding defaults.
 * Used by useEffectiveColors hook to merge user settings with SDC defaults.
 */
export interface EffectiveColors {
  /** Resolved logo URL (user or default) */
  logo: string;
  /** Resolved banner/OG image URL */
  banner: string;
  /** Resolved hero image URL */
  heroImage: string;
  /** Primary brand color */
  primary: string;
  /** Secondary color */
  secondary: string;
  /** Accent color */
  accent: string;
  /** Background color */
  background: string;
  /** Gradient end color */
  gradientEnd: string;
  /** Text color */
  text: string;
  /** Card background color */
  cardBg: string;
  /** Secondary text color */
  secondaryText: string;
  /** Hero overlay color */
  heroOverlay: string;
  /** Button text color */
  buttonText: string;
  /** Link color */
  link: string;
  /** Footer background color */
  footerBg: string;
  /** Glow effect color */
  glow: string;
  /** Border color */
  border: string;
}

/**
 * Animation, effects, and typography settings.
 * Used by useStyleSettings hook to provide consistent style access.
 */
export interface StyleSettings {
  /** Animation style (none, subtle, normal, dramatic) */
  animationStyle: string;
  /** Animation speed (slow, normal, fast) */
  animationSpeed: string;
  /** CTA button animation type */
  ctaAnimationType: string;
  /** Section entrance animation type */
  sectionAnimationType: string;
  /** Card border radius setting */
  cardBorderRadius: string;
  /** Card shadow intensity */
  cardShadowIntensity: string;
  /** Gradient direction */
  gradientDirection: string;
  /** Button style variant */
  buttonStyle: string;
  /** Heading font family */
  fontHeading: string;
  /** Body font family */
  fontBody: string;
}
