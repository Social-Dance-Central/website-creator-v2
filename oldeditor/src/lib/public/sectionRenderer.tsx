/**
 * @file sectionRenderer.tsx
 * @description Shared section content renderer used by PublicLanding.
 * Maps section types to their corresponding display components.
 * 
 * This centralizes section rendering logic to ensure consistency
 * between public display and editor preview.
 */

import { SECTION_TYPES } from "./sectionTypeKeys";
import { AboutSection } from "@/components/public/sections/AboutSection";
import { LocationSection } from "@/components/public/sections/LocationSection";
import { HighlightsSection } from "@/components/public/sections/HighlightsSection";
import { DetailsSection } from "@/components/public/sections/DetailsSection";
import { GallerySection } from "@/components/public/sections/GallerySection";
import { ImageSection } from "@/components/public/sections/ImageSection";
import { LinksSection } from "@/components/public/sections/LinksSection";
import { InfoSection } from "@/components/public/sections/InfoSection";
import { AttributesSection } from "@/components/public/sections/AttributesSection";
import { HtmlBlockSection } from "@/components/public/sections/HtmlBlockSection";
import { ScriptSection } from "@/components/public/sections/ScriptSection";
import { VideoSection } from "@/components/public/sections/VideoSection";
import { TestimonialsSection } from "@/components/public/sections/TestimonialsSection";
import { PricingSection } from "@/components/public/sections/PricingSection";
import { FormSection } from "@/components/public/sections/FormSection";
import { DownloadsSection } from "@/components/public/sections/DownloadsSection";
import { BlogSection } from "@/components/public/sections/BlogSection";
import { ButtonSection } from "@/components/public/sections/ButtonSection";
import { TicketTailorSection } from "@/components/public/sections/TicketTailorSection";
import { CountdownSection } from "@/components/public/sections/CountdownSection";
import { ShortcodeSection } from "@/components/public/sections/ShortcodeSection";
import { EnhancedGallerySection } from "@/components/public/sections/EnhancedGallerySection";

interface EffectiveColorsParam {
  cardBg?: string;
  text?: string;
  primary?: string;
  secondaryText?: string;
  border?: string;
  glow?: string;
}

/**
 * Props for the section renderer.
 * Note: section uses 'any' because content structure varies by section type
 * and the actual data doesn't strictly match TypeScript interfaces.
 */
interface RenderSectionProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  section: any;
  pageId?: string;
  pageTitle?: string;
  effectiveColors?: EffectiveColorsParam;
  isPreview?: boolean;
  isHalfWidth?: boolean;
  onBlogNavigate?: (slug: string) => void;
}

/**
 * Renders the appropriate content component for a given section type.
 * 
 * @param props.section - The section object with type and content
 * @param props.pageId - Page ID for form submissions
 * @param props.pageTitle - Page title for form email subjects
 * @param props.effectiveColors - Color values for styled sections
 * @param props.isPreview - Whether rendering in editor preview mode
 * @returns React component for the section type
 */
export const renderSectionContent = ({
  section,
  pageId,
  pageTitle,
  effectiveColors = {},
  isPreview = false,
  isHalfWidth = false,
  onBlogNavigate,
}: RenderSectionProps): React.ReactNode => {
  const content = section.content || {};
  switch (section.type) {
    case SECTION_TYPES.ABOUT:
      return <AboutSection content={content.text} />;

    case SECTION_TYPES.LOCATION:
      return (
        <LocationSection
          venueName={content.venueName}
          address={content.address}
          city={content.city}
          country={content.country}
        />
      );

    case SECTION_TYPES.HIGHLIGHTS:
      return (
        <HighlightsSection 
          highlights={content.highlights} 
          isHalfWidth={isHalfWidth}
          displayMode={content.highlightsDisplayMode}
          alignment={content.highlightsAlignment}
        />
      );

    case SECTION_TYPES.DETAILS:
      return (
        <DetailsSection
          danceStyles={content.danceStyles}
          instructors={content.instructors}
          djs={content.djs}
          dressCode={content.dressCode}
          customDetails={content.customDetails}
        />
      );

    case SECTION_TYPES.GALLERY:
      return <GallerySection images={content.images} isHalfWidth={isHalfWidth} />;

    case SECTION_TYPES.IMAGE:
      return (
        <ImageSection
          image={content.image}
          caption={content.caption}
          altText={content.altText}
        />
      );

    case SECTION_TYPES.LINKS:
      return <LinksSection links={content.links} />;

    case SECTION_TYPES.INFO:
      return <InfoSection items={content.items} />;

    case SECTION_TYPES.ATTRIBUTES:
      return (
        <AttributesSection 
          attributes={content.attributes} 
          glowColor={effectiveColors.glow}
          alignment={content.alignment}
        />
      );

    case SECTION_TYPES.HTML_BLOCK:
      return (
        <HtmlBlockSection
          title={content.title}
          htmlContent={content.htmlContent}
          alignment={content.htmlBlockAlignment}
        />
      );

    case SECTION_TYPES.SCRIPT:
      return (
        <ScriptSection
          scriptContent={content.scriptContent}
          alignment={content.scriptAlignment}
          isHalfWidth={isHalfWidth}
        />
      );

    case SECTION_TYPES.VIDEO:
      return (
        <VideoSection
          videoType={content.videoType}
          videoUrl={content.videoUrl}
          caption={content.caption}
        />
      );

    case SECTION_TYPES.TESTIMONIALS:
      return (
        <TestimonialsSection
          testimonials={content.testimonials}
          effectiveColors={{
            cardBackground: effectiveColors.cardBg || "",
            text: effectiveColors.text || "",
            primary: effectiveColors.primary || "",
            secondaryText: effectiveColors.secondaryText || "",
            border: effectiveColors.border || "",
          }}
        />
      );

    case SECTION_TYPES.PRICING:
      return <PricingSection tiers={content.tiers} />;

    case SECTION_TYPES.FORM:
      return (
        <FormSection
          formTitle={content.formTitle}
          formDescription={content.formDescription}
          fields={content.fields}
          submitLabel={content.submitLabel}
          successMessage={content.successMessage}
          notificationEmail={content.notificationEmail}
          emailSubject={content.emailSubject}
          pageId={pageId}
          sectionId={section.id?.toString()}
          pageTitle={pageTitle}
          spamProtection={content.spamProtection}
        />
      );

    case SECTION_TYPES.DOWNLOADS:
      return <DownloadsSection files={content.files} />;

    case SECTION_TYPES.BLOG:
      return (
        <BlogSection
          section={section}
          pageId={pageId || ""}
          effectiveColors={{
            text: effectiveColors.text || "",
            cardBackground: effectiveColors.cardBg || "",
            primary: effectiveColors.primary || "",
            secondaryText: effectiveColors.secondaryText || "",
          }}
          isPreview={isPreview}
          onBlogNavigate={onBlogNavigate}
        />
      );

    case SECTION_TYPES.BUTTON:
      return (
        <ButtonSection
          buttonLabel={content.buttonLabel}
          buttonType={content.buttonType}
          buttonTarget={content.buttonTarget}
          buttonAlignment={content.buttonAlignment}
          buttonStyle={content.buttonStyle}
          buttonSubtitle={content.buttonSubtitle}
        />
      );

    case SECTION_TYPES.TICKET_TAILOR:
      return (
        <TicketTailorSection
          ticketTailorShortcode={content.ticketTailorShortcode}
          alignment={content.ticketTailorAlignment}
        />
      );

    case SECTION_TYPES.COUNTDOWN:
      return (
        <CountdownSection
          targetDate={content.countdownTargetDate}
          targetTime={content.countdownTargetTime}
          expiredText={content.countdownExpiredText}
          style={content.countdownStyle}
          alignment={content.countdownAlignment}
          glowColor={effectiveColors.glow}
        />
      );

    case SECTION_TYPES.SHORTCODE:
      return (
        <ShortcodeSection
          shortcodeContent={content.shortcodeContent}
          alignment={content.shortcodeAlignment}
          isHalfWidth={isHalfWidth}
        />
      );

    case SECTION_TYPES.ENHANCED_GALLERY:
      return (
        <EnhancedGallerySection
          images={content.enhancedGalleryImages?.length ? content.enhancedGalleryImages : content.images}
          layout={content.enhancedGalleryLayout}
          columns={content.enhancedGalleryColumns}
          gap={content.enhancedGalleryGap}
          hoverEffect={content.enhancedGalleryHoverEffect}
          overlayText={content.enhancedGalleryOverlayText}
          borderEnabled={content.enhancedGalleryBorderEnabled}
          borderColor={content.enhancedGalleryBorderColor}
          glowEnabled={content.enhancedGalleryGlowEnabled}
          glowColor={content.enhancedGalleryGlowColor}
          roundness={content.enhancedGalleryRoundness}
          showCaptions={content.enhancedGalleryShowCaptions}
          imageFit={content.enhancedGalleryImageFit}
          isHalfWidth={isHalfWidth}
        />
      );

    default:
      return <p>Unknown section type: {section.type}</p>;
  }
};
