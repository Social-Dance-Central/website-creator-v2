import { lazy, Suspense, useEffect } from "react";
import type { Section, UnknownSection, EffectiveColors, StyleSettings, Page } from "@/types";
import { SECTION_TYPE } from "@/constants/section-types";

// Single source of truth for the code-split section chunks: used both to build the
// lazy components below AND to warm them after hydration (see warmSectionChunks),
// so a client-side navigation renders the destination sections without the
// skeleton → full-content height jump. The `as [unknown as] Promise<…>` casts
// avoid unsafe-any member access on the wildcard module shapes.
type SectionModule = { default: React.ComponentType<Record<string, unknown>> };
const loadSection = {
  AboutSection: () => import("./AboutSection") as Promise<SectionModule>,
  HighlightsSection: () => import("./HighlightsSection") as Promise<SectionModule>,
  InfoSection: () => import("./InfoSection") as Promise<SectionModule>,
  AttributesSection: () => import("./AttributesSection") as Promise<SectionModule>,
  TestimonialsSection: () => import("./TestimonialsSection") as Promise<SectionModule>,
  BlogSection: () => import("./BlogSection") as unknown as Promise<SectionModule>,
  CountdownSection: () => import("./CountdownSection") as Promise<SectionModule>,
  GallerySection: () => import("./GallerySection") as Promise<SectionModule>,
  ImageSection: () => import("./ImageSection") as Promise<SectionModule>,
  VideoSection: () => import("./VideoSection") as Promise<SectionModule>,
  DownloadsSection: () => import("./DownloadsSection") as Promise<SectionModule>,
  LinksSection: () => import("./LinksSection") as unknown as Promise<SectionModule>,
  ButtonSection: () => import("./ButtonSection") as unknown as Promise<SectionModule>,
  EnhancedGallerySection: () => import("./EnhancedGallerySection") as Promise<SectionModule>,
  LocationSection: () => import("./LocationSection") as Promise<SectionModule>,
  DetailsSection: () => import("./DetailsSection") as Promise<SectionModule>,
  PricingSection: () => import("./PricingSection") as unknown as Promise<SectionModule>,
  FormSection: () => import("./FormSection") as Promise<SectionModule>,
  TicketTailorSection: () => import("./TicketTailorSection") as Promise<SectionModule>,
  HtmlBlockSection: () => import("./HtmlBlockSection") as Promise<SectionModule>,
  ScriptSection: () => import("./ScriptSection") as Promise<SectionModule>,
  ShortcodeSection: () => import("./ShortcodeSection") as Promise<SectionModule>,
  HeroBlockSection: () => import("./HeroBlockSection") as unknown as Promise<SectionModule>,
} as const;

const AboutSection = lazy(loadSection.AboutSection);
const HighlightsSection = lazy(loadSection.HighlightsSection);
const InfoSection = lazy(loadSection.InfoSection);
const AttributesSection = lazy(loadSection.AttributesSection);
const TestimonialsSection = lazy(loadSection.TestimonialsSection);
const BlogSection = lazy(loadSection.BlogSection);
const CountdownSection = lazy(loadSection.CountdownSection);
const GallerySection = lazy(loadSection.GallerySection);
const ImageSection = lazy(loadSection.ImageSection);
const VideoSection = lazy(loadSection.VideoSection);
const DownloadsSection = lazy(loadSection.DownloadsSection);
const LinksSection = lazy(loadSection.LinksSection);
const ButtonSection = lazy(loadSection.ButtonSection);
const EnhancedGallerySection = lazy(loadSection.EnhancedGallerySection);
const LocationSection = lazy(loadSection.LocationSection);
const DetailsSection = lazy(loadSection.DetailsSection);
const PricingSection = lazy(loadSection.PricingSection);
const FormSection = lazy(loadSection.FormSection);
const TicketTailorSection = lazy(loadSection.TicketTailorSection);
const HtmlBlockSection = lazy(loadSection.HtmlBlockSection);
const ScriptSection = lazy(loadSection.ScriptSection);
const ShortcodeSection = lazy(loadSection.ShortcodeSection);
const HeroBlockSection = lazy(loadSection.HeroBlockSection);

// Warm every section chunk once, at idle after the first render, so a subsequent
// client-side (SPA) navigation to another page renders its sections immediately
// instead of showing the Suspense skeleton then expanding to full height. Vite
// dedupes: a chunk already fetched by the current page resolves instantly.
let sectionChunksWarmed = false;
function warmSectionChunks(): void {
  if (sectionChunksWarmed || typeof window === "undefined") return;
  sectionChunksWarmed = true;
  // requestIdleCallback isn't in every browser (e.g. older Safari); fall back to
  // a short timeout. Cast via `unknown` so the method is genuinely optional (the
  // lib.dom Window types it as required), otherwise the fallback reads as dead code.
  const ric = (window as unknown as {
    requestIdleCallback?: (cb: () => void) => number;
  }).requestIdleCallback;
  const schedule = ric ? ric.bind(window) : (cb: () => void) => window.setTimeout(cb, 200);
  schedule(() => {
    for (const load of Object.values(loadSection)) {
      void load().catch(() => { /* prefetch is best-effort */ });
    }
  });
}

interface SectionRendererProps {
  section: Section | UnknownSection;
  effectiveColors: EffectiveColors;
  styleSettings: StyleSettings;
  /** The resolved page — required for the "hero" section (synthetic hero page). */
  page?: Page;
  pageId?: string;
  pageTitle?: string;
  isPreview?: boolean;
  /** Cards per row when this section is inside a card-grid row (2/3/4); undefined when full-width. */
  cardColumns?: number;
  onBlogNavigate?: (slug: string) => void;
}

function UnknownSectionFallback({ type }: { type: string }) {
  return (
    <p className="text-sm text-muted-foreground italic p-4">
      Unknown section type: {type}
    </p>
  );
}

function SectionFallback() {
  return <div className="py-8 animate-pulse bg-muted/20 rounded-lg" aria-hidden="true" />;
}

type SectionContent = Record<string, unknown>;

function getContent(section: Section | UnknownSection): SectionContent {
  return (section as { content?: SectionContent }).content ?? {};
}

function str(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

function num(v: unknown): number | undefined {
  return typeof v === "number" ? v : undefined;
}

function bool(v: unknown): boolean | undefined {
  return typeof v === "boolean" ? v : undefined;
}

function arr(v: unknown): unknown[] | undefined {
  return Array.isArray(v) ? v : undefined;
}

/**
 * Maps a section type string to its corresponding React component.
 * Uses React.lazy + Suspense for code splitting.
 */
export function SectionRenderer({
  section,
  effectiveColors,
  styleSettings,
  page,
  pageId,
  pageTitle,
  isPreview = false,
  cardColumns,
  onBlogNavigate,
}: SectionRendererProps) {
  // Prefetch the remaining section chunks at idle so a later client-side (SPA)
  // navigation renders its sections without the skeleton → full-height jump.
  // Published site only — the editor loads chunks on demand as sections mount.
  useEffect(() => {
    if (!isPreview) warmSectionChunks();
  }, [isPreview]);

  const c = getContent(section);
  const isFullWidth = section.layout === "full-width";
  // A section inside a card-grid row is narrower than a standard card. Keep the
  // legacy "half width" compact behavior (script/shortcode overflow handling) for
  // any grid card; the grid-based sections additionally use cardColumns to thin
  // their inner column count at the narrowest (3/4-up) widths.
  const isHalfWidth = cardColumns != null;

  function renderContent() {
    switch (section.type) {
      case SECTION_TYPE.ABOUT:
        return <AboutSection content={str(c.text)} />;

      case SECTION_TYPE.LOCATION:
        return (
          <LocationSection
            venueName={str(c.venueName)}
            address={str(c.address)}
            city={str(c.city)}
            country={str(c.country)}
          />
        );

      case SECTION_TYPE.HIGHLIGHTS:
        return (
          <HighlightsSection
            highlights={arr(c.highlights)}
            cardColumns={cardColumns}
            displayMode={str(c.highlightsDisplayMode)}
            alignment={str(c.highlightsAlignment)}
          />
        );

      case SECTION_TYPE.INFO:
        return <InfoSection items={arr(c.items)} />;

      case SECTION_TYPE.ATTRIBUTES:
        return (
          <AttributesSection
            attributes={arr(c.attributes)}
            glowColor={effectiveColors.glow}
            alignment={str(c.alignment)}
          />
        );

      case SECTION_TYPE.TESTIMONIALS:
        return (
          <TestimonialsSection
            testimonials={arr(c.testimonials)}
            effectiveColors={{
              cardBackground: effectiveColors.cardBg,
              text: effectiveColors.text,
              heading: effectiveColors.heading,
              cardText: effectiveColors.cardText,
              primary: effectiveColors.primary,
              secondaryText: effectiveColors.secondaryText,
              border: effectiveColors.border,
            }}
          />
        );

      case SECTION_TYPE.BLOG:
        return (
          <BlogSection
            section={section}
            pageId={pageId ?? ""}
            effectiveColors={{
              text: effectiveColors.text,
              heading: effectiveColors.heading,
              cardText: effectiveColors.cardText,
              cardBackground: effectiveColors.cardBg,
              primary: effectiveColors.primary,
              secondaryText: effectiveColors.secondaryText,
            }}
            isPreview={isPreview}
            onBlogNavigate={onBlogNavigate}
          />
        );

      case SECTION_TYPE.COUNTDOWN:
        return (
          <CountdownSection
            targetDate={str(c.countdownTargetDate)}
            targetTime={str(c.countdownTargetTime)}
            timezone={str(c.countdownTimezone)}
            expiredText={str(c.countdownExpiredText)}
            style={str(c.countdownStyle)}
            alignment={str(c.countdownAlignment)}
            glowColor={effectiveColors.glow}
          />
        );

      case SECTION_TYPE.GALLERY:
        return <GallerySection images={arr(c.images)} cardColumns={cardColumns} />;

      case SECTION_TYPE.IMAGE:
        return (
          <ImageSection
            image={str(c.image)}
            caption={str(c.caption)}
            altText={str(c.altText)}
            linkType={str(c.linkType)}
            linkTarget={str(c.linkTarget)}
            sections={page?.sections}
          />
        );

      case SECTION_TYPE.VIDEO:
        return (
          <VideoSection
            videoType={str(c.videoType)}
            videoUrl={str(c.videoUrl)}
            caption={str(c.caption)}
          />
        );

      case SECTION_TYPE.DOWNLOADS:
        return <DownloadsSection files={arr(c.files)} />;

      case SECTION_TYPE.LINKS:
        return (
          <LinksSection
            links={arr(c.links)}
            styleSettings={styleSettings}
            effectiveColors={effectiveColors}
            page={page}
            sections={page?.sections}
          />
        );

      case SECTION_TYPE.BUTTON:
        return (
          <ButtonSection
            buttonLabel={str(c.buttonLabel)}
            buttonType={str(c.buttonType)}
            buttonTarget={str(c.buttonTarget)}
            buttonAlignment={str(c.buttonAlignment)}
            buttonStyle={str(c.buttonStyle)}
            buttonSubtitle={str(c.buttonSubtitle)}
            buttonAnimate={str(c.buttonAnimate)}
            styleSettings={styleSettings}
            effectiveColors={effectiveColors}
            page={page}
            sections={page?.sections}
          />
        );

      case SECTION_TYPE.ENHANCED_GALLERY: {
        const rawImages = arr(c.enhancedGalleryImages);
        const images = rawImages?.length ? rawImages : arr(c.images);
        return (
          <EnhancedGallerySection
            images={images}
            layout={str(c.enhancedGalleryLayout)}
            columns={num(c.enhancedGalleryColumns)}
            gap={str(c.enhancedGalleryGap)}
            hoverEffect={str(c.enhancedGalleryHoverEffect)}
            overlayText={bool(c.enhancedGalleryOverlayText)}
            borderEnabled={bool(c.enhancedGalleryBorderEnabled)}
            borderColor={str(c.enhancedGalleryBorderColor)}
            glowEnabled={bool(c.enhancedGalleryGlowEnabled)}
            glowColor={str(c.enhancedGalleryGlowColor)}
            roundness={str(c.enhancedGalleryRoundness)}
            showCaptions={bool(c.enhancedGalleryShowCaptions)}
            imageFit={str(c.enhancedGalleryImageFit)}
            cardColumns={cardColumns}
          />
        );
      }

      case SECTION_TYPE.DETAILS:
        return (
          <DetailsSection
            danceStyles={arr(c.danceStyles)}
            instructors={arr(c.instructors)}
            djs={arr(c.djs)}
            dressCode={str(c.dressCode)}
            customDetails={arr(c.customDetails)}
          />
        );

      case SECTION_TYPE.PRICING:
        return (
          <PricingSection
            tiers={arr(c.tiers)}
            columns={num(c.pricingColumns)}
            styleSettings={styleSettings}
            effectiveColors={effectiveColors}
            page={page}
            sections={page?.sections}
          />
        );

      case SECTION_TYPE.FORM:
        return (
          <FormSection
            formTitle={str(c.formTitle)}
            formDescription={str(c.formDescription)}
            fields={arr(c.fields)}
            submitLabel={str(c.submitLabel)}
            successMessage={str(c.successMessage)}
            notificationEmail={str(c.notificationEmail)}
            emailSubject={str(c.emailSubject)}
            pageId={pageId}
            sectionId={section.id}
            pageTitle={pageTitle}
            spamProtection={c.spamProtection}
          />
        );

      case SECTION_TYPE.TICKET_TAILOR:
        return (
          <TicketTailorSection
            ticketTailorShortcode={str(c.ticketTailorShortcode)}
            alignment={str(c.ticketTailorAlignment)}
          />
        );

      case SECTION_TYPE.HTML_BLOCK:
        return (
          <HtmlBlockSection
            title={str(c.title)}
            htmlContent={str(c.htmlContent)}
            alignment={str(c.htmlBlockAlignment)}
            isFullWidth={isFullWidth}
          />
        );

      case SECTION_TYPE.SCRIPT:
        return (
          <ScriptSection
            scriptContent={str(c.scriptContent)}
            alignment={str(c.scriptAlignment)}
            isHalfWidth={isHalfWidth}
            isFullWidth={isFullWidth}
          />
        );

      case SECTION_TYPE.SHORTCODE:
        return (
          <ShortcodeSection
            shortcodeContent={str(c.shortcodeContent)}
            alignment={str(c.shortcodeAlignment)}
            isHalfWidth={isHalfWidth}
            isFullWidth={isFullWidth}
          />
        );

      case SECTION_TYPE.HERO:
        // Renders the page-hero visuals from the section's own config. Needs the
        // resolved page (for color/font/logo inheritance); no-op without it.
        return page ? (
          <HeroBlockSection
            page={page}
            content={c}
            styleSettings={styleSettings}
            titleAs={section.title_heading_level ?? "h2"}
            isPreview={isPreview}
          />
        ) : null;

      case SECTION_TYPE.EMPTY:
        // Spacer card: renders no content — just an empty borderless slot.
        return null;

      case SECTION_TYPE.METADATA:
        // Page node: structural-only. Carries navigation fields but renders
        // nothing. It is also excluded upstream (PublicLanding sortedSections /
        // SectionPage anchor render) so no wrapper is emitted around it.
        return null;

      default:
        return <UnknownSectionFallback type={section.type} />;
    }
  }

  return <Suspense fallback={<SectionFallback />}>{renderContent()}</Suspense>;
}
