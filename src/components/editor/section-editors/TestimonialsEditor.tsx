import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { Quote, Star } from "lucide-react";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { InlineTitleInput } from "@/components/editor/shared/InlineTitleInput";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { PanelFieldLabel } from "@/components/editor/shared/PanelGroup";

interface Testimonial {
  id?: string;
  quote: string;
  authorName: string;
  authorTitle?: string;
  authorImage?: string;
  rating?: number;
}

interface TestimonialsEditorProps {
  sectionId: string;
  pageId?: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function TestimonialsEditor({ pageId, content, onContentChange }: TestimonialsEditorProps) {
  const { t } = useTranslation("editor");
  const testimonials: Testimonial[] = Array.isArray(content.testimonials)
    ? (content.testimonials as Testimonial[])
    : [];

  const save = (updated: Testimonial[]) => { onContentChange({ testimonials: updated }); };

  const addTestimonial = () => { save([...testimonials, { id: crypto.randomUUID(), quote: "", authorName: "" }]); };

  const updateTestimonial = <K extends keyof Testimonial>(index: number, field: K, value: Testimonial[K]) => {
    const existing = testimonials[index];
    if (!existing) return;
    const updated = [...testimonials];
    updated[index] = { ...existing, [field]: value };
    save(updated);
  };

  const removeTestimonial = (index: number) => { save(testimonials.filter((_, i) => i !== index)); };

  const reorder = (from: number, to: number) => {
    const updated = [...testimonials];
    const [moved] = updated.splice(from, 1);
    if (moved) updated.splice(to, 0, moved);
    save(updated);
  };

  const displayMode = content.displayMode === "carousel" ? "carousel" : "grid";
  const autoRotate = content.autoRotate !== false;
  const rotationSeconds = typeof content.rotationSeconds === "number" ? content.rotationSeconds : 6;
  const showReviewBadge = content.showReviewBadge === true;
  const reviewRating = typeof content.reviewRating === "number" ? content.reviewRating : undefined;
  const reviewCount = typeof content.reviewCount === "number" ? content.reviewCount : undefined;
  const reviewSourceLabel = typeof content.reviewSourceLabel === "string" ? content.reviewSourceLabel : "";
  const reviewProfileUrl = typeof content.reviewProfileUrl === "string" ? content.reviewProfileUrl : "";
  const googlePlaceId = typeof content.googlePlaceId === "string" ? content.googlePlaceId : "";
  const googleSyncedAt = typeof content.googleSyncedAt === "string" ? content.googleSyncedAt : "";

  const parseOptionalNumber = (raw: string): number | undefined => {
    const trimmed = raw.trim();
    if (trimmed === "") return undefined;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : undefined;
  };

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <PanelFieldLabel>{t("Layout")}</PanelFieldLabel>

        <FieldRow label={t("Display style")}>
          <ChromeSegmented
            ariaLabel={t("Display style")}
            value={displayMode}
            onChange={(v) => { onContentChange({ displayMode: v }); }}
            options={[
              { value: "grid", label: t("Grid") },
              { value: "carousel", label: t("Carousel") },
            ]}
          />
        </FieldRow>

        {displayMode === "carousel" && (
          <>
            <ChromeSwitchRow
              label={t("Auto-rotate")}
              help={t("Cards advance on a timer. Always off for visitors who prefer reduced motion.")}
              checked={autoRotate}
              onChange={(checked) => { onContentChange({ autoRotate: checked }); }}
            />
            {autoRotate && (
              <FieldRow label={t("Seconds per card")} help={t("Between 2 and 30")}>
                <Input
                  type="number"
                  min={2}
                  max={30}
                  value={String(rotationSeconds)}
                  onChange={(e) => {
                    onContentChange({ rotationSeconds: parseOptionalNumber(e.target.value) ?? 6 });
                  }}
                />
              </FieldRow>
            )}
          </>
        )}
      </div>

      <div className="space-y-3">
        <PanelFieldLabel>{t("Rating badge")}</PanelFieldLabel>

        <ChromeSwitchRow
          label={t("Show rating badge")}
          help={t('A summary pill above the cards, e.g. "★ 4.9 · 166 reviews on Google".')}
          checked={showReviewBadge}
          onChange={(checked) => { onContentChange({ showReviewBadge: checked }); }}
        />

        {showReviewBadge && (
          <>
            <FieldRow label={t("Rating")} help={t("Overridden by Google when a Place ID is synced")}>
              <Input
                type="number"
                min={0}
                max={5}
                step={0.1}
                value={reviewRating === undefined ? "" : String(reviewRating)}
                placeholder="4.9"
                onChange={(e) => { onContentChange({ reviewRating: parseOptionalNumber(e.target.value) }); }}
              />
            </FieldRow>

            <FieldRow label={t("Review count")} help={t("Overridden by Google when a Place ID is synced")}>
              <Input
                type="number"
                min={0}
                value={reviewCount === undefined ? "" : String(reviewCount)}
                placeholder="166"
                onChange={(e) => { onContentChange({ reviewCount: parseOptionalNumber(e.target.value) }); }}
              />
            </FieldRow>

            <FieldRow label={t("Badge label")}>
              <Input
                value={reviewSourceLabel}
                placeholder={t("reviews on Google")}
                onChange={(e) => { onContentChange({ reviewSourceLabel: e.target.value }); }}
              />
            </FieldRow>

            <FieldRow label={t("Badge link")} help={t("Optional — opens your Google reviews page")}>
              <Input
                value={reviewProfileUrl}
                placeholder="https://g.page/r/..."
                onChange={(e) => { onContentChange({ reviewProfileUrl: e.target.value }); }}
              />
            </FieldRow>
          </>
        )}
      </div>

      <div className="space-y-3">
        <PanelFieldLabel>{t("Google reviews")}</PanelFieldLabel>

        <FieldRow
          label={t("Google Place ID")}
          help={t("When set, and this site's Google Places API key is entered in Advanced → Google reviews (admin only), publishing bakes your live rating and up to 5 Google reviews into this section. Leave empty to use the testimonials below.")}
        >
          <Input
            value={googlePlaceId}
            placeholder="ChIJ..."
            onChange={(e) => { onContentChange({ googlePlaceId: e.target.value }); }}
          />
        </FieldRow>

        {googleSyncedAt && (
          <p className="text-[11px] text-chrome-ink-3">
            {t("Last synced from Google: {{when}}", { when: new Date(googleSyncedAt).toLocaleString() })}
          </p>
        )}
      </div>

    <ChromeItemList
      items={testimonials}
      getKey={(testimonial, i) => testimonial.id ?? String(i)}
      onReorder={reorder}
      onAdd={addTestimonial}
      addLabel={t("Add testimonial")}
      emptyLabel={t("No testimonials yet")}
      renderItem={(testimonial, index) => ({
        icon: <Quote />,
        label: testimonial.authorName || t("Testimonial {{n}}", { n: index + 1 }),
        onDelete: () => { removeTestimonial(index); },
        name: (
          <InlineTitleInput
            value={testimonial.authorName}
            onChange={(e) => { updateTestimonial(index, "authorName", e.target.value); }}
            placeholder={t("Author name")}
            aria-label={t("Testimonial {{n}} author name", { n: index + 1 })}
          />
        ),
        control: (
          <div className="space-y-3">
            <FieldRow label={t("Quote")}>
              <RichTextEditor
                content={testimonial.quote}
                onChange={(v) => { updateTestimonial(index, "quote", v); }}
                minHeight="100px"
                pageId={pageId}
              />
            </FieldRow>

            <FieldRow label={t("Title / role")}>
              <Input
                value={testimonial.authorTitle ?? ""}
                onChange={(e) => { updateTestimonial(index, "authorTitle", e.target.value); }}
                placeholder={t("Dance Instructor")}
              />
            </FieldRow>

            <FieldRow label={t("Rating")} help={t("Click a star to set, click it again to clear")}>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    // TODO(i18n): plural
                    aria-label={t("{{n}} star{{plural}}", { n: star, plural: star === 1 ? "" : "s" })}
                    onClick={() => { updateTestimonial(index, "rating", testimonial.rating === star ? undefined : star); }}
                    className="p-1 transition-transform hover:scale-110"
                  >
                    <Star className={`h-5 w-5 ${testimonial.rating !== undefined && star <= testimonial.rating ? "fill-yellow-400 text-yellow-400" : "text-chrome-ink-3"}`} />
                  </button>
                ))}
              </div>
            </FieldRow>

            <ImageUpload
              label={t("Author photo")}
              value={testimonial.authorImage ?? ""}
              onChange={(url) => { updateTestimonial(index, "authorImage", url); }}
              pageId={pageId}
            />
          </div>
        ),
      })}
    />
    </div>
  );
}
