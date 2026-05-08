import { Star } from "lucide-react";
import { toCSS } from "@/lib/public/colorUtils";

interface Testimonial {
  quote: string;
  authorName: string;
  authorTitle?: string;
  authorImage?: string;
  rating?: number;
}

interface EffectiveColors {
  cardBackground?: string;
  text?: string;
  primary?: string;
  secondaryText?: string;
  border?: string;
}

interface TestimonialsSectionProps {
  testimonials?: Testimonial[];
  effectiveColors?: EffectiveColors;
}

export const TestimonialsSection = ({ testimonials = [], effectiveColors }: TestimonialsSectionProps) => {
  if (!testimonials.length) {
    return <p className="text-muted-foreground">No testimonials added yet</p>;
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8">
      {testimonials.map((testimonial, index) => (
        <div
          key={index}
          className="backdrop-blur-sm rounded-2xl p-6 md:p-8 shadow-lg hover:shadow-xl transition-all duration-300 hover:-translate-y-1 flex flex-col items-center text-center"
          style={{
            backgroundColor: effectiveColors?.cardBackground ? toCSS(effectiveColors.cardBackground) : undefined,
            borderColor: effectiveColors?.border ? toCSS(effectiveColors.border) : undefined,
            borderWidth: effectiveColors?.border ? '1px' : undefined,
            borderStyle: effectiveColors?.border ? 'solid' : undefined,
          }}
        >
          {/* Author Photo - Large & Centered */}
          {testimonial.authorImage ? (
            <img
              src={testimonial.authorImage}
              alt={testimonial.authorName}
              className="w-20 h-20 md:w-24 md:h-24 rounded-full object-cover ring-4 mb-4"
              style={{ 
                '--tw-ring-color': effectiveColors?.primary ? `${toCSS(effectiveColors.primary)}33` : undefined 
              } as React.CSSProperties}
            />
          ) : (
            <div 
              className="w-20 h-20 md:w-24 md:h-24 rounded-full flex items-center justify-center ring-4 mb-4"
              style={{ 
                backgroundColor: effectiveColors?.primary ? `${toCSS(effectiveColors.primary)}33` : undefined,
                '--tw-ring-color': effectiveColors?.primary ? `${toCSS(effectiveColors.primary)}1a` : undefined,
              } as React.CSSProperties}
            >
              <span 
                className="text-2xl md:text-3xl font-bold"
                style={{ color: effectiveColors?.primary ? toCSS(effectiveColors.primary) : undefined }}
              >
                {(testimonial.authorName || 'A').charAt(0).toUpperCase()}
              </span>
            </div>
          )}

          {/* Author Name & Title */}
          <h4 
            className="font-semibold text-lg mb-1"
            style={{ color: effectiveColors?.text ? toCSS(effectiveColors.text) : undefined }}
          >
            {testimonial.authorName}
          </h4>
          {testimonial.authorTitle && (
            <p 
              className="text-sm mb-3"
              style={{ color: effectiveColors?.secondaryText ? toCSS(effectiveColors.secondaryText) : undefined }}
            >
              {testimonial.authorTitle}
            </p>
          )}

          {/* Star Rating */}
          {testimonial.rating && (
            <div className="flex gap-1 mb-4">
              {[1, 2, 3, 4, 5].map((star) => (
                <Star
                  key={star}
                  className={`h-4 w-4 ${
                    star <= testimonial.rating!
                      ? "fill-yellow-400 text-yellow-400"
                      : "text-muted-foreground/30"
                  }`}
                />
              ))}
            </div>
          )}

          {/* Quote Text */}
          {testimonial.quote && testimonial.quote.replace(/<[^>]*>/g, '').trim() && (
            <div 
              className="leading-relaxed italic prose prose-sm max-w-none prose-strong:text-inherit prose-em:text-inherit prose-hr:border-current [&_p]:mb-2 [&_a]:underline [&_strong]:font-semibold [&_em]:italic"
              style={{ 
                color: effectiveColors?.text ? `${toCSS(effectiveColors.text)}cc` : undefined,
                '--link-color': effectiveColors?.primary ? toCSS(effectiveColors.primary) : undefined,
              } as React.CSSProperties}
              dangerouslySetInnerHTML={{ __html: `"${testimonial.quote.replace(/^"|"$/g, '')}"` }}
            />
          )}
        </div>
      ))}
    </div>
  );
};
