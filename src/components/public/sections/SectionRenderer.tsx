/**
 * @file SectionRenderer.tsx
 * @description The dispatch hub: turns one stored section into the props of its lazy
 * public section component. Used by the editor preview AND by the statically exported
 * customer site, so everything here must stay browser-safe and SSR-deterministic.
 *
 * CONTENT TYPING (audit T4). `section` is `Section | UnknownSection`, and
 * `UnknownSection.type` is `z.string()`, so the discriminated union collapses and a
 * `case` narrows nothing on its own. Instead of reading `content` through blind
 * coercers, each case tags the bag with its own schema via `sectionFields(section, type)`
 * and reads it with `readStr` / `readNum` / `readBool` / `readArr`, which check the KEY
 * and its DECLARED schema type at compile time while still verifying the value at
 * runtime. See `src/lib/public/section-fields.ts` for why the narrowing is done this way
 * (and why a render-time `sectionSchema.safeParse` would break exported sites).
 *
 * Consequences for the escape hatch that remains:
 *  - `readRaw(...)` = a declared key deliberately read without its schema type (an object
 *    handed straight to a normalizer).
 *
 * List props are normalized ONCE here (`src/lib/public/section-items.ts`) so the section
 * components receive typed items and never parse content themselves.
 */

import { Suspense, useEffect, useMemo } from "react";
import type { Section, UnknownSection, EffectiveColors, StyleSettings, Page } from "@/types";
import { toStringArray } from "@/lib/public/coerce";
import {
  readArr,
  readBool,
  readNum,
  readRaw,
  readStr,
  sectionFields,
} from "@/lib/public/section-fields";
import {
  toAttributeItems,
  toCustomDetails,
  toDownloadFiles,
  toFaqItems,
  toFormFields,
  toHighlightItems,
  toLinkItems,
  toPollOptions,
  toPricingTiers,
  toSpamProtection,
  toTestimonialItems,
} from "@/lib/public/section-items";
import { classParamPrefix } from "@/lib/public/class-schedule";
import { scheduleFromContent, scheduleFromSections, toSessionListItems } from "@/lib/public/schedule";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { useAppConfig } from "@/components/public/AppConfigContext";
import { SECTION_TYPE, sectionTypeRenders } from "@/constants/section-types";
import { pageMenuParentId } from "@/components/public/navigation/build-nav-items";
import {
  AboutSection,
  AttributesSection,
  BlogSection,
  ButtonSection,
  CountdownSection,
  DetailsSection,
  DownloadsSection,
  EnhancedGallerySection,
  FormSection,
  HeroBlockSection,
  HighlightsSection,
  HtmlBlockSection,
  ImageSection,
  InfoSection,
  LinksSection,
  LocationSection,
  PricingSection,
  ScriptSection,
  ShortcodeSection,
  TestimonialsSection,
  TicketTailorSection,
  VideoSection,
  warmSectionChunks,
  ScheduleSection,
  TeamsSection,
  SessionListSection,
  PageMenuSection,
  StoreSection,
  AppHighlightSection,
  SpotifySection,
  PollSection,
  SurveySection,
  TicketStoreSection,
  ImageCarouselSection,
  ClassScheduleSection,
  // section-scaffold:public-import
} from "./section-loaders";

interface SectionRendererProps {
  section: Section | UnknownSection;
  effectiveColors: EffectiveColors;
  styleSettings: StyleSettings;
  /** The resolved page — required for the "hero" section (synthetic hero page). */
  page?: Page;
  pageId?: string;
  isPreview?: boolean;
  /** Cards per row when this section is inside a card-grid row (2/3/4); undefined when full-width. */
  cardColumns?: number;
  onBlogNavigate?: (slug: string) => void;
  /** Full-bleed hero-replacement block: media renders with square corners. */
  bleed?: boolean;
}

function UnknownSectionFallback({ type }: { type: string }) {
  return (
    <p className="text-sm text-muted-foreground italic p-4">
      Unknown section type: {type}
    </p>
  );
}

/** The page of a section rendered without one (stable, so the app config memoizes). */
const NO_PAGE: Record<string, never> = {};

function SectionFallback() {
  return <div className="py-8 animate-pulse bg-muted/20 rounded-lg" aria-hidden="true" />;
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
  isPreview = false,
  cardColumns,
  onBlogNavigate,
  bleed = false,
}: SectionRendererProps) {
  // Prefetch the remaining section chunks at idle so a later client-side (SPA)
  // navigation renders its sections without the skeleton → full-height jump.
  // Published site only — the editor loads chunks on demand as sections mount.
  useEffect(() => {
    if (!isPreview) warmSectionChunks();
  }, [isPreview]);

  const isFullWidth = section.layout === "full-width";
  // A section inside a card-grid row is narrower than a standard card. Keep the
  // legacy "half width" compact behavior (script/shortcode overflow handling) for
  // any grid card; the grid-based sections additionally use cardColumns to thin
  // their inner column count at the narrowest (3/4-up) widths.
  const isHalfWidth = cardColumns != null;
  // App-mode plugins (Admin → App mode → Plugins). Teams & scores off: team data
  // renders nowhere. My schedule off: no bookmarks and no share image.
  const { app, plugins } = useAppConfig(page ?? NO_PAGE);
  const teamsOn = app.teams;
  const mySchedule = app.mySchedule;
  // Festival data, built once per content identity + plugin switches (never per render,
  // so the sections' own memos hold): a Schedule section from its own content, Teams
  // and Session list from the page's schedule. `scheduleFromContent` is the only
  // normalizer — it reads the whole content bag and applies the plugin switches.
  const isSchedule = section.type === SECTION_TYPE.SCHEDULE;
  const scheduleContent = isSchedule ? section.content : undefined;
  const timeZone = page?.app_timezone;
  const language = usePublicLanguageCode();
  const ownSchedule = useMemo(
    () => (isSchedule ? scheduleFromContent(scheduleContent, { teams: teamsOn, mySchedule, timeZone, language }) : undefined),
    [isSchedule, scheduleContent, teamsOn, mySchedule, timeZone, language],
  );
  const readsPageSchedule = section.type === SECTION_TYPE.TEAMS || section.type === SECTION_TYPE.SESSION_LIST;
  const pageSections = page?.sections;
  const pageSchedule = useMemo(
    () => (readsPageSchedule ? scheduleFromSections(pageSections, { teams: teamsOn, mySchedule, language }) : undefined),
    [readsPageSchedule, pageSections, teamsOn, mySchedule, language],
  );
  // App-only types (schedule, teams, session list, page menu) render nothing while
  // app mode — or the owning plugin — is off. The page renderers also drop them
  // from the body (no empty wrapper); this guard covers every other caller.
  const typeRenders = sectionTypeRenders(section.type, app.enabled, plugins);

  function renderContent() {
    // Switching on the local (not `section.type`) is what lets each case narrow the
    // type to its literal, which in turn selects the content schema the reads below
    // are checked against.
    const type = section.type;
    if (!typeRenders) return null;

    switch (type) {
      case SECTION_TYPE.ABOUT: {
        const c = sectionFields(section, type);
        return <AboutSection content={readStr(c, "text")} />;
      }

      case SECTION_TYPE.LOCATION: {
        const c = sectionFields(section, type);
        return (
          <LocationSection
            venueName={readStr(c, "venueName")}
            address={readStr(c, "address")}
            city={readStr(c, "city")}
            country={readStr(c, "country")}
          />
        );
      }

      case SECTION_TYPE.HIGHLIGHTS: {
        const c = sectionFields(section, type);
        return (
          <HighlightsSection
            highlights={toHighlightItems(readArr(c, "highlights"))}
            cardColumns={cardColumns}
            displayMode={readStr(c, "highlightsDisplayMode")}
            alignment={readStr(c, "highlightsAlignment")}
          />
        );
      }

      case SECTION_TYPE.INFO: {
        const c = sectionFields(section, type);
        return <InfoSection items={toFaqItems(readArr(c, "items"))} />;
      }

      case SECTION_TYPE.ATTRIBUTES: {
        const c = sectionFields(section, type);
        return (
          <AttributesSection
            attributes={toAttributeItems(readArr(c, "attributes"))}
            glowColor={effectiveColors.glow}
            alignment={readStr(c, "alignment")}
            revealStagger={readBool(c, "revealStagger")}
          />
        );
      }

      case SECTION_TYPE.TESTIMONIALS: {
        const c = sectionFields(section, type);
        return (
          <TestimonialsSection
            testimonials={toTestimonialItems(readArr(c, "testimonials"))}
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
      }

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

      case SECTION_TYPE.COUNTDOWN: {
        const c = sectionFields(section, type);
        return (
          <CountdownSection
            targetDate={readStr(c, "countdownTargetDate")}
            targetTime={readStr(c, "countdownTargetTime")}
            timezone={readStr(c, "countdownTimezone")}
            expiredText={readStr(c, "countdownExpiredText")}
            style={readStr(c, "countdownStyle")}
            alignment={readStr(c, "countdownAlignment")}
            showSeconds={readBool(c, "countdownShowSeconds")}
            glowColor={effectiveColors.glow}
          />
        );
      }

      case SECTION_TYPE.IMAGE: {
        const c = sectionFields(section, type);
        return (
          <ImageSection
            image={readStr(c, "image")}
            caption={readStr(c, "caption")}
            captionFaded={readBool(c, "captionFaded") !== false}
            altText={readStr(c, "altText")}
            linkType={readStr(c, "linkType")}
            linkTarget={readStr(c, "linkTarget")}
            sections={page?.sections}
            bleed={bleed}
          />
        );
      }

      case SECTION_TYPE.VIDEO: {
        const c = sectionFields(section, type);
        return (
          <VideoSection
            videoType={readStr(c, "videoType")}
            videoUrl={readStr(c, "videoUrl")}
            description={readStr(c, "videoDescription")}
            caption={readStr(c, "caption")}
          />
        );
      }

      case SECTION_TYPE.DOWNLOADS: {
        const c = sectionFields(section, type);
        return <DownloadsSection files={toDownloadFiles(readArr(c, "files"))} />;
      }

      case SECTION_TYPE.LINKS: {
        const c = sectionFields(section, type);
        return (
          <LinksSection
            links={toLinkItems(readArr(c, "links"))}
            styleSettings={styleSettings}
            effectiveColors={effectiveColors}
            page={page}
            sections={page?.sections}
          />
        );
      }

      case SECTION_TYPE.BUTTON: {
        const c = sectionFields(section, type);
        return (
          <ButtonSection
            buttonLabel={readStr(c, "buttonLabel")}
            buttonType={readStr(c, "buttonType")}
            buttonTarget={readStr(c, "buttonTarget")}
            buttonAlignment={readStr(c, "buttonAlignment")}
            buttonStyle={readStr(c, "buttonStyle")}
            buttonSubtitle={readStr(c, "buttonSubtitle")}
            buttonAnimate={readStr(c, "buttonAnimate")}
            styleSettings={styleSettings}
            effectiveColors={effectiveColors}
            page={page}
            sections={page?.sections}
          />
        );
      }

      case SECTION_TYPE.ENHANCED_GALLERY: {
        const c = sectionFields(section, type);
        const images = readArr(c, "enhancedGalleryImages") ?? [];
        return (
          <EnhancedGallerySection
            images={images}
            layout={readStr(c, "enhancedGalleryLayout")}
            columns={readNum(c, "enhancedGalleryColumns")}
            gap={readStr(c, "enhancedGalleryGap")}
            hoverEffect={readStr(c, "enhancedGalleryHoverEffect")}
            overlayText={readStr(c, "enhancedGalleryOverlayText")}
            borderEnabled={readBool(c, "enhancedGalleryBorderEnabled")}
            borderColor={readStr(c, "enhancedGalleryBorderColor")}
            glowEnabled={readBool(c, "enhancedGalleryGlowEnabled")}
            glowColor={readStr(c, "enhancedGalleryGlowColor")}
            roundness={readStr(c, "enhancedGalleryRoundness")}
            showCaptions={readBool(c, "enhancedGalleryShowCaptions")}
            imageFit={readStr(c, "enhancedGalleryImageFit")}
            cardColumns={cardColumns}
          />
        );
      }

      case SECTION_TYPE.DETAILS: {
        const c = sectionFields(section, type);
        return (
          <DetailsSection
            danceStyles={toStringArray(readArr(c, "danceStyles") ?? [])}
            instructors={toStringArray(readArr(c, "instructors") ?? [])}
            djs={toStringArray(readArr(c, "djs") ?? [])}
            dressCode={readStr(c, "dressCode")}
            customDetails={toCustomDetails(readArr(c, "customDetails"))}
          />
        );
      }

      case SECTION_TYPE.PRICING: {
        const c = sectionFields(section, type);
        return (
          <PricingSection
            tiers={toPricingTiers(readArr(c, "tiers"))}
            columns={readNum(c, "pricingColumns")}
            styleSettings={styleSettings}
            effectiveColors={effectiveColors}
            page={page}
            sections={page?.sections}
          />
        );
      }

      case SECTION_TYPE.FORM: {
        const c = sectionFields(section, type);
        return (
          <FormSection
            formTitle={readStr(c, "formTitle")}
            formDescription={readStr(c, "formDescription")}
            fields={toFormFields(readArr(c, "fields"))}
            submitLabel={readStr(c, "submitLabel")}
            successMessage={readStr(c, "successMessage")}
            resetLabel={readStr(c, "resetLabel")}
            pageId={pageId}
            sectionId={section.id}
            spamProtection={toSpamProtection(readRaw(c, "spamProtection"))}
          />
        );
      }

      case SECTION_TYPE.TICKET_TAILOR: {
        const c = sectionFields(section, type);
        return (
          <TicketTailorSection
            ticketTailorShortcode={readStr(c, "ticketTailorShortcode")}
            alignment={readStr(c, "ticketTailorAlignment")}
          />
        );
      }

      case SECTION_TYPE.HTML_BLOCK: {
        const c = sectionFields(section, type);
        return (
          <HtmlBlockSection
            // `title` is rendered by the section wrapper; the block keeps its own copy.
            title={readStr(c, "title")}
            htmlContent={readStr(c, "htmlContent")}
            alignment={readStr(c, "htmlBlockAlignment")}
            isFullWidth={isFullWidth}
          />
        );
      }

      case SECTION_TYPE.SCRIPT: {
        const c = sectionFields(section, type);
        return (
          <ScriptSection
            scriptContent={readStr(c, "scriptContent")}
            alignment={readStr(c, "scriptAlignment")}
            isHalfWidth={isHalfWidth}
            isFullWidth={isFullWidth}
          />
        );
      }

      case SECTION_TYPE.SHORTCODE: {
        const c = sectionFields(section, type);
        return (
          <ShortcodeSection
            shortcodeContent={readStr(c, "shortcodeContent")}
            alignment={readStr(c, "shortcodeAlignment")}
            isHalfWidth={isHalfWidth}
            isFullWidth={isFullWidth}
          />
        );
      }

      case SECTION_TYPE.HERO: {
        const c = sectionFields(section, type);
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
      }

      case SECTION_TYPE.SCHEDULE: {
        if (!ownSchedule) return null;
        return (
          <ScheduleSection
            sectionId={section.id}
            shareEyebrow={app.name}
            shareImages={{ logo: page?.logo, background: page?.hero_image_mobile || page?.hero_image }}
            tutorial={!isPreview}
            accountBackend={app.accounts ? app.backend : null}
            schedule={ownSchedule}
          />
        );
      }

      case SECTION_TYPE.TEAMS: {
        const c = sectionFields(section, type);
        if (!pageSchedule) return null;
        return (
          <TeamsSection
            schedule={pageSchedule}
            showSessions={readBool(c, "show_sessions") !== false}
          />
        );
      }

      case SECTION_TYPE.SESSION_LIST: {
        const c = sectionFields(section, type);
        if (!pageSchedule) return null;
        return (
          <SessionListSection
            schedule={pageSchedule}
            items={toSessionListItems(readArr(c, "entries"))}
          />
        );
      }

      case SECTION_TYPE.PAGE_MENU: {
        const c = sectionFields(section, type);
        const style = readStr(c, "menu_style");
        if (!page) return null;
        return (
          <PageMenuSection
            parentId={pageMenuParentId(section, readStr(c, "source"))}
            menuStyle={style === "glass" || style === "outline" ? style : "theme"}
            page={page}
            sections={page.sections ?? []}
            effectiveColors={effectiveColors}
            styleSettings={styleSettings}
          />
        );
      }

      case SECTION_TYPE.STORE: {
        const c = sectionFields(section, type);
        return (
          <StoreSection
            products={readArr(c, "store_products")}
            currency={readRaw(c, "store_currency")}
            intro={readStr(c, "text")}
            pageId={pageId ?? page?.id}
          />
        );
      }

      case SECTION_TYPE.APP_HIGHLIGHT:
        return <AppHighlightSection content={section.content} sections={page?.sections} />;

      case SECTION_TYPE.SPOTIFY: {
        const c = sectionFields(section, type);
        return (
          <SpotifySection
            url={readStr(c, "spotifyUrl")}
            size={readStr(c, "spotifySize")}
            theme={readStr(c, "spotifyTheme")}
            alignment={readStr(c, "spotifyAlignment")}
          />
        );
      }

      case SECTION_TYPE.POLL: {
        const c = sectionFields(section, type);
        return (
          <PollSection
            pollId={readStr(c, "poll_id")}
            question={readStr(c, "question")}
            title={readStr(c, "title")}
            alignment={readStr(c, "alignment")}
            options={toPollOptions(readArr(c, "options"))}
            answerType={readStr(c, "answer_type") === "text" ? "text" : readStr(c, "answer_type") === "vote" ? "vote" : "choice"}
            placeholder={readStr(c, "placeholder")}
            backend={app.backend}
            accountsEnabled={app.accounts}
            isPreview={isPreview}
          />
        );
      }

      case SECTION_TYPE.SURVEY: {
        const c = sectionFields(section, type);
        return (
          <SurveySection
            surveyId={readStr(c, "survey_id")}
            steps={readArr(c, "steps")}
            title={readStr(c, "title")}
            intro={readStr(c, "intro")}
            closingTitle={readStr(c, "closing_title")}
            closing={readStr(c, "closing")}
            rewardNote={readStr(c, "reward_note")}
            startLabel={readStr(c, "start_label")}
            submitLabel={readStr(c, "submit_label")}
            points={readNum(c, "points")}
            open={readBool(c, "open")}
            backend={app.backend}
            accountsEnabled={app.accounts}
            isPreview={isPreview}
          />
        );
      }

      case SECTION_TYPE.TICKET_STORE: {
        const c = sectionFields(section, type);
        return (
          <TicketStoreSection
            storeId={section.id}
            passes={readRaw(c, "ticket_passes")}
            currency={readRaw(c, "ticket_currency")}
            maxTickets={readRaw(c, "ticket_max_tickets")}
            askHolderEmail={readRaw(c, "ticket_ask_holder_email") === true}
            terms={readRaw(c, "ticket_terms") === true}
            termsUrl={readRaw(c, "ticket_terms_url")}
            nonRefundable={readRaw(c, "ticket_non_refundable") === true}
            nonRefundableUrl={readRaw(c, "ticket_non_refundable_url")}
            passFees={readRaw(c, "ticket_pass_fees")}
            feePercent={readRaw(c, "ticket_booking_fee_percent")}
            feeFixed={readRaw(c, "ticket_booking_fee_fixed")}
            publishableKey={page?.ticket_stripe_publishable_key}
            account={page?.ticket_stripe_mode === "connect" ? page.ticket_stripe_account : undefined}
            color={readRaw(c, "ticket_email_color")}
            fieldColor={readRaw(c, "ticket_form_field_color")}
            isPreview={isPreview}
          />
        );
      }

      case SECTION_TYPE.IMAGE_CAROUSEL: {
        const c = sectionFields(section, type);
        return (
          <ImageCarouselSection
            images={readArr(c, "carouselImages")}
            movement={readStr(c, "carouselMovement")}
            imageFit={readStr(c, "carouselImageFit")}
            tileShape={readStr(c, "carouselTileShape")}
            interval={readNum(c, "carouselInterval")}
            direction={readStr(c, "carouselDirection")}
            height={readNum(c, "carouselHeight")}
            heightMobile={readNum(c, "carouselHeightMobile")}
            gap={readNum(c, "carouselGap")}
            roundness={readStr(c, "carouselRoundness")}
            showArrows={readBool(c, "carouselShowArrows")}
            autoplay={readBool(c, "carouselAutoplay")}
            pauseOnHover={readBool(c, "carouselPauseOnHover")}
            sections={page?.sections}
            bleed={bleed}
          />
        );
      }

      case SECTION_TYPE.CLASS_SCHEDULE: {
        const c = sectionFields(section, type);
        return (
          <ClassScheduleSection
            sectionId={section.id}
            source={readStr(c, "class_source")}
            buenoSchool={readStr(c, "bueno_school_id")}
            classes={readArr(c, "classes")}
            showFilters={readBool(c, "class_show_filters") !== false}
            snapshot={readRaw(c, "class_snapshot")}
            paramPrefix={classParamPrefix(page?.sections, section.id)}
            isPreview={isPreview}
          />
        );
      }

      // section-scaffold:render-case
      case SECTION_TYPE.EMPTY:
        // Spacer card: renders no content — just an empty borderless slot.
        return null;

      case SECTION_TYPE.METADATA:
        // Page node: structural-only. Carries navigation fields but renders
        // nothing. It is also excluded upstream (PublicLanding sortedSections /
        // SectionPage anchor render) so no wrapper is emitted around it.
        return null;

      default:
        return <UnknownSectionFallback type={type} />;
    }
  }

  return <Suspense fallback={<SectionFallback />}>{renderContent()}</Suspense>;
}
