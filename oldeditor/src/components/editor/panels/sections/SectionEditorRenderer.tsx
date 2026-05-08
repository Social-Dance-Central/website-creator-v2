/**
 * @file SectionEditorRenderer.tsx
 * @description Renders the appropriate editor component based on section type
 */

import { AboutEditor } from "../../section-editors/AboutEditor";
import { LocationEditor } from "../../section-editors/LocationEditor";
import { HighlightsEditor } from "../../section-editors/HighlightsEditor";
import { DetailsEditor } from "../../section-editors/DetailsEditor";
import { GalleryEditor } from "../../section-editors/GalleryEditor";
import { ImageSectionEditor } from "../../section-editors/ImageSectionEditor";
import { LinksEditor } from "../../section-editors/LinksEditor";
import { HtmlBlockEditor } from "../../section-editors/HtmlBlockEditor";
import { InfoEditor } from "../../section-editors/InfoEditor";
import { AttributesEditor } from "../../section-editors/AttributesEditor";
import { ScriptEditor } from "../../section-editors/ScriptEditor";
import { VideoEditor } from "../../section-editors/VideoEditor";
import { TestimonialsEditor } from "../../section-editors/TestimonialsEditor";
import { PricingEditor } from "../../section-editors/PricingEditor";
import { FormEditor } from "../../section-editors/FormEditor";
import { DownloadsEditor } from "../../section-editors/DownloadsEditor";
import { BlogSectionEditor } from "../../section-editors/BlogSectionEditor";
import { ButtonEditor } from "../../section-editors/ButtonEditor";
import { TicketTailorEditor } from "../../section-editors/TicketTailorEditor";
import { CountdownEditor } from "../../section-editors/CountdownEditor";
import { ShortcodeEditor } from "../../section-editors/ShortcodeEditor";
import { EnhancedGalleryEditor } from "../../section-editors/EnhancedGalleryEditor";

import type { Page, Section } from "@/types/page";

interface RenderSectionEditorProps {
  section: Section;
  index: number;
  sections: Section[];
  updateSectionContent: (index: number, content: Record<string, unknown>) => void;
  page: Page;
  setPage: (page: Page) => void;
  currentLanguage: string;
  isDefaultLanguage: boolean;
}

/**
 * Get effective content for a section, merging translations with defaults
 */
function getEffectiveContent(
  section: Section,
  page: Page,
  currentLanguage: string,
  isDefaultLanguage: boolean
): Record<string, unknown> {
  const defaultContent = (section.content || {}) as Record<string, unknown>;
  
  if (isDefaultLanguage) {
    return defaultContent;
  }
  
  // Merge: start with default, overlay translations
  const translations = page.translations as Record<string, Record<string, unknown>> | undefined;
  const langTranslation = translations?.[currentLanguage];
  const sectionsTranslation = langTranslation?.sections as Record<string, Record<string, unknown>> | undefined;
  const translatedContent = sectionsTranslation?.[String(section.id)] || {};
  
  return { ...defaultContent, ...translatedContent };
}

export function renderSectionEditor({
  section,
  index,
  sections,
  updateSectionContent,
  page,
  setPage,
  currentLanguage,
  isDefaultLanguage,
}: RenderSectionEditorProps): React.ReactNode {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const content = getEffectiveContent(section, page, currentLanguage, isDefaultLanguage) as Record<string, any>;

  switch (section.type) {
    case "about":
      return <AboutEditor content={content.text} onChange={(text) => updateSectionContent(index, { text })} pageId={page.id} themeTextColor={page.color_text} themeBackground={page.color_background} themeCardBackground={page.color_card_background} />;
    case "location":
      return (
        <LocationEditor
          venueName={content.venueName}
          address={content.address}
          city={content.city}
          country={content.country}
          onChange={(field, value) => updateSectionContent(index, { ...content, [field]: value })}
        />
      );
    case "highlights":
      return (
        <HighlightsEditor
          highlights={content.highlights}
          displayMode={content.highlightsDisplayMode}
          alignment={content.highlightsAlignment}
          onChange={(highlights) => updateSectionContent(index, { highlights })}
          onDisplayModeChange={(highlightsDisplayMode) => updateSectionContent(index, { highlightsDisplayMode })}
          onAlignmentChange={(highlightsAlignment) => updateSectionContent(index, { highlightsAlignment })}
          pageId={page.id}
          themeTextColor={page.color_text}
          themeBackground={page.color_background}
          themeCardBackground={page.color_card_background}
        />
      );
    case "details":
      return (
        <DetailsEditor
          danceStyles={content.danceStyles}
          instructors={content.instructors}
          djs={content.djs}
          dressCode={content.dressCode}
          customDetails={content.customDetails}
          onChange={(field, value) => updateSectionContent(index, { ...content, [field]: value })}
        />
      );
    case "gallery":
      return <GalleryEditor images={content.images} onChange={(images) => updateSectionContent(index, { images })} pageId={page.id} />;
    case "image":
      return (
        <ImageSectionEditor
          image={content.image}
          caption={content.caption}
          altText={content.altText}
          onChange={(field, value) => updateSectionContent(index, { ...content, [field]: value })}
          pageId={page.id}
        />
      );
    case "links":
      return <LinksEditor links={content.links} sections={sections} onChange={(links) => updateSectionContent(index, { links })} />;
    case "info":
      return <InfoEditor items={content.items} onChange={(items) => updateSectionContent(index, { items })} pageId={page.id} themeTextColor={page.color_text} themeBackground={page.color_background} themeCardBackground={page.color_card_background} />;
    case "attributes":
      return (
        <AttributesEditor 
          attributes={content.attributes} 
          alignment={content.alignment}
          onChange={(attributes) => updateSectionContent(index, { attributes })}
          onAlignmentChange={(alignment) => updateSectionContent(index, { alignment })}
        />
      );
    case "html_block":
      return (
        <HtmlBlockEditor
          title={content.title}
          htmlContent={content.htmlContent}
          alignment={content.htmlBlockAlignment}
          onChange={(field, value) => updateSectionContent(index, { ...content, [field]: value })}
          onAlignmentChange={(htmlBlockAlignment) => updateSectionContent(index, { htmlBlockAlignment })}
        />
      );
    case "script":
      return (
        <ScriptEditor
          scriptContent={content.scriptContent}
          alignment={content.scriptAlignment}
          onChange={(scriptContent) => updateSectionContent(index, { scriptContent })}
          onAlignmentChange={(scriptAlignment) => updateSectionContent(index, { scriptAlignment })}
        />
      );
    case "video":
      return (
        <VideoEditor
          videoType={content.videoType}
          videoUrl={content.videoUrl}
          caption={content.caption}
          onChange={(field, value) => updateSectionContent(index, { ...content, [field]: value })}
          pageId={page.id}
        />
      );
    case "testimonials":
      return <TestimonialsEditor testimonials={content.testimonials} onChange={(testimonials) => updateSectionContent(index, { testimonials })} pageId={page.id} themeTextColor={page.color_text} themeBackground={page.color_background} themeCardBackground={page.color_card_background} />;
    case "pricing":
      return <PricingEditor tiers={content.tiers} onChange={(tiers) => updateSectionContent(index, { tiers })} pageId={page.id} themeTextColor={page.color_text} themeBackground={page.color_background} themeCardBackground={page.color_card_background} />;
    case "form":
      return (
        <FormEditor
          formTitle={content.formTitle}
          formDescription={content.formDescription}
          fields={content.fields}
          submitLabel={content.submitLabel}
          successMessage={content.successMessage}
          notificationEmail={content.notificationEmail}
          emailSubject={content.emailSubject}
          spamProtection={content.spamProtection}
          onChange={(field, value) => updateSectionContent(index, { ...content, [field]: value })}
        />
      );
    case "downloads":
      return <DownloadsEditor files={content.files} onChange={(files) => updateSectionContent(index, { files })} pageId={page.id} />;
    case "blog":
      return (
        <BlogSectionEditor
          section={section as Section}
          onChange={(updatedSection) => {
            const updatedSections = [...sections];
            updatedSections[index] = updatedSection;
            setPage({ ...page, sections: updatedSections });
          }}
        />
      );
    case "button":
      return (
        <ButtonEditor
          buttonLabel={content.buttonLabel}
          buttonType={content.buttonType}
          buttonTarget={content.buttonTarget}
          buttonAlignment={content.buttonAlignment}
          buttonStyle={content.buttonStyle}
          buttonSubtitle={content.buttonSubtitle}
          sections={sections}
          onChange={(field, value) => updateSectionContent(index, { ...content, [field]: value })}
        />
      );
    case "ticket_tailor":
      return (
        <TicketTailorEditor
          ticketTailorShortcode={content.ticketTailorShortcode}
          alignment={content.ticketTailorAlignment}
          onChange={(ticketTailorShortcode) => updateSectionContent(index, { ticketTailorShortcode })}
          onAlignmentChange={(ticketTailorAlignment) => updateSectionContent(index, { ticketTailorAlignment })}
        />
      );
    case "countdown":
      return (
        <CountdownEditor
          targetDate={content.countdownTargetDate}
          targetTime={content.countdownTargetTime}
          expiredText={content.countdownExpiredText}
          style={content.countdownStyle}
          alignment={content.countdownAlignment}
          onChange={(field, value) => updateSectionContent(index, { ...content, [field]: value })}
        />
      );
    case "shortcode":
      return (
        <ShortcodeEditor
          shortcodeContent={content.shortcodeContent}
          alignment={content.shortcodeAlignment}
          onChange={(shortcodeContent) => updateSectionContent(index, { shortcodeContent })}
          onAlignmentChange={(shortcodeAlignment) => updateSectionContent(index, { shortcodeAlignment })}
        />
      );
    case "enhanced_gallery":
      return (
        <EnhancedGalleryEditor
          images={content.enhancedGalleryImages}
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
          onChange={(updates) => updateSectionContent(index, { ...content, ...updates })}
          pageId={page.id}
        />
      );
    default:
      return <p className="text-sm text-muted-foreground">Unknown section type</p>;
  }
}
