import { Star } from "lucide-react";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { toCSS, withAlpha } from "@/lib/colors";
import type { PublicTestimonial } from "@/lib/public/section-items";

interface TestimonialColors {
  cardBackground?: string;
  text?: string;
  heading?: string;
  cardText?: string;
  primary?: string;
  secondaryText?: string;
  border?: string;
}

interface TestimonialsSectionProps {
  /** Normalized by `toTestimonialItems` at the SectionRenderer boundary. */
  testimonials?: PublicTestimonial[];
  effectiveColors?: TestimonialColors;
}

export default function TestimonialsSection({
  testimonials: items = [],
  effectiveColors,
}: TestimonialsSectionProps) {
  if (!items.length) {
    return <p className="text-muted-foreground">No testimonials added yet</p>;
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8">
      {items.map((testimonial, index) => (
        <div
          key={`${testimonial.authorName}-${String(index)}`}
          className="backdrop-blur-sm rounded-2xl p-6 md:p-8 shadow-lg hover:shadow-xl transition-all duration-300 hover:-translate-y-1 flex flex-col items-center text-center"
          style={{
            backgroundColor: effectiveColors?.cardBackground
              ? toCSS(effectiveColors.cardBackground)
              : undefined,
            borderColor: effectiveColors?.border ? toCSS(effectiveColors.border) : undefined,
            borderWidth: effectiveColors?.border ? "1px" : undefined,
            borderStyle: effectiveColors?.border ? "solid" : undefined,
          }}
        >
          {testimonial.authorImage ? (
            <img
              src={testimonial.authorImage}
              alt={testimonial.authorName}
              className="w-20 h-20 md:w-24 md:h-24 rounded-full object-cover ring-4 mb-4"
              style={
                {
                  "--tw-ring-color": effectiveColors?.primary
                    ? withAlpha(effectiveColors.primary, 20)
                    : undefined,
                } as React.CSSProperties
              }
            />
          ) : (
            <div
              className="w-20 h-20 md:w-24 md:h-24 rounded-full flex items-center justify-center ring-4 mb-4"
              style={
                {
                  backgroundColor: effectiveColors?.primary
                    ? withAlpha(effectiveColors.primary, 20)
                    : undefined,
                  "--tw-ring-color": effectiveColors?.primary
                    ? withAlpha(effectiveColors.primary, 10)
                    : undefined,
                } as React.CSSProperties
              }
            >
              <span
                className="text-2xl md:text-3xl font-bold"
                style={{
                  color: effectiveColors?.primary ? toCSS(effectiveColors.primary) : undefined,
                }}
              >
                {(testimonial.authorName.match(/\p{L}/u)?.[0] ?? "A").toUpperCase()}
              </span>
            </div>
          )}

          <h4
            className="font-semibold text-lg mb-1"
            style={{
              color: effectiveColors?.cardText ? toCSS(effectiveColors.cardText) : undefined,
            }}
          >
            {testimonial.authorName}
          </h4>

          {testimonial.authorTitle && (
            <p
              className="text-sm mb-3"
              style={{
                color: effectiveColors?.secondaryText
                  ? toCSS(effectiveColors.secondaryText)
                  : undefined,
              }}
            >
              {testimonial.authorTitle}
            </p>
          )}

          {testimonial.rating !== undefined && testimonial.rating > 0 && (
            <div className="flex gap-1 mb-4">
              {[1, 2, 3, 4, 5].map((star) => (
                <Star
                  key={star}
                  className={`h-4 w-4 ${
                    star <= (testimonial.rating ?? 0)
                      ? "fill-yellow-400 text-yellow-400"
                      : "text-muted-foreground/30"
                  }`}
                />
              ))}
            </div>
          )}

          {testimonial.quote && testimonial.quote.replace(/<[^>]*>/g, "").trim() && (
            <div
              style={
                {
                  color: effectiveColors?.cardText
                    ? withAlpha(effectiveColors.cardText, 80)
                    : undefined,
                  "--link-color": effectiveColors?.primary
                    ? toCSS(effectiveColors.primary)
                    : undefined,
                } as React.CSSProperties
              }
            >
              <SafeHtml
                html={`"${testimonial.quote.replace(/^"|"$/g, "")}"`}
                mode="permissive"
                className="rich-text leading-relaxed italic prose prose-sm max-w-none prose-strong:text-inherit prose-em:text-inherit prose-hr:border-current [&_p]:mb-2 [&_a]:underline [&_strong]:font-semibold [&_em]:italic"
              />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
