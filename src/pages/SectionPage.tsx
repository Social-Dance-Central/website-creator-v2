/**
 * @file SectionPage.tsx
 * @description The hosted `/:slug` route: a thin DATA-LIFECYCLE wrapper around
 * the one real sub-page renderer, {@link SectionPagePreview}.
 *
 * It owns only what a route owns — the slug (params or `previewSlug`), the page
 * fetch (`useSectionPageData`), the loading screen and the 404 — and then hands
 * off to the same component the exported site mounts on `/:slug` (see
 * `SECTION_PAGE` in server/worker/templates/scaffold.ts). It used to be a THIRD
 * hand-maintained copy of the sub-page shell and had silently drifted from the
 * one that actually publishes (CTA animation type, button gradient tokens,
 * full-width inset, pricing card width, card-row packing by count instead of
 * span units, untranslated colors). Rendering logic must NEVER come back here:
 * anything visual belongs in SectionPagePreview so the editor route, the editor
 * preview and the published page cannot disagree.
 */

import { useParams } from "react-router";
import { LoadingScreen } from "@/components/shared/LoadingScreen";
import { SectionPagePreview } from "@/components/public/SectionPagePreview";
import { findSubPageSection } from "@/lib/public/section-navigation";
import NotFound from "./NotFound";
import { useSectionPageData } from "./section-page/use-section-page-data";
import type { Page } from "@/types";

export interface SectionPageProps {
  page?: Page;
  isPreview?: boolean;
  previewSlug?: string;
  previewLanguage?: string;
  onPreviewNavigate?: (slug: string | null) => void;
  onSectionClick?: (sectionId: string) => void;
  onBlogNavigate?: (slug: string) => void;
}

const SectionPage = ({
  page: pageProp,
  isPreview = false,
  previewSlug,
  previewLanguage,
  onPreviewNavigate,
  onSectionClick,
  onBlogNavigate,
}: SectionPageProps) => {
  const params = useParams<{ slug: string }>();
  const slug = previewSlug ?? params.slug;
  const { page, loading, notFound } = useSectionPageData(pageProp, slug);

  if (loading) return <LoadingScreen />;

  // No such sub-page → the real 404 page, matching the exported site (whose
  // SectionPage template gates on the bundled slug set). The editor preview
  // keeps SectionPagePreview's inline "Section not found" message instead, so a
  // half-configured page still shows its chrome while the user fixes the slug.
  if (!page) return isPreview ? <SectionNotFoundPlaceholder slug={slug} /> : <NotFound />;
  if (notFound || !findSubPageSection(page.sections ?? [], slug)) {
    if (!isPreview) return <NotFound />;
  }

  return (
    <SectionPagePreview
      page={page}
      slug={slug ?? ""}
      isPreview={isPreview}
      previewLanguage={previewLanguage}
      onPreviewNavigate={onPreviewNavigate}
      onSectionClick={onSectionClick}
      onBlogNavigate={onBlogNavigate}
    />
  );
};

/** Preview-only stand-in when there is no page data at all to render chrome from. */
function SectionNotFoundPlaceholder({ slug }: { slug: string | undefined }) {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <p>Section not found: /{slug}</p>
    </div>
  );
}

export default SectionPage;
