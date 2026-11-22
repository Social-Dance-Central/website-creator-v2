import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Star } from "lucide-react";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { toCSS, withAlpha } from "@/lib/colors";
import type { PublicTestimonial } from "@/lib/public/section-items";
import type { ReviewBadge } from "@/lib/public/reviews";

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
  /** Normalized by `resolveReviewsPresentation` / `toTestimonialItems` at the SectionRenderer boundary. */
  testimonials?: PublicTestimonial[];
  effectiveColors?: TestimonialColors;
  /** "grid" (default) renders the static card grid; "carousel" auto-rotates one card at a time. */
  displayMode?: "grid" | "carousel";
  /** Carousel: auto-advance on a timer (default true). Always off under prefers-reduced-motion. */
  autoRotate?: boolean;
  /** Carousel auto-advance interval, seconds (default 6). */
  rotationSeconds?: number;
  /** Aggregate rating badge shown above the cards (null = hidden). */
  badge?: ReviewBadge | null;
}

/** `true` while the visitor asks for reduced motion. SSR-safe (false until mounted). */
function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const onChange = () => { setReduced(mq.matches); };
    mq.addEventListener("change", onChange);
    return () => { mq.removeEventListener("change", onChange); };
  }, []);
  return reduced;
}

/** One review card. Markup is unchanged from the legacy grid so it reads identically in
 *  both the grid and the carousel. */
function TestimonialCard({
  testimonial,
  effectiveColors,
}: {
  testimonial: PublicTestimonial;
  effectiveColors?: TestimonialColors;
}) {
  return (
    <div
      className="backdrop-blur-sm rounded-2xl p-6 md:p-8 shadow-lg hover:shadow-xl transition-all duration-300 hover:-translate-y-1 flex flex-col items-center text-center h-full"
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
            {(testimonial.authorName || "A").charAt(0).toUpperCase()}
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
  );
}

/** The aggregate "★ 4.9 · 166 reviews on Google" badge. */
function ReviewBadgeView({
  badge,
  effectiveColors,
}: {
  badge: ReviewBadge;
  effectiveColors?: TestimonialColors;
}) {
  const parts = [
    badge.rating !== null && (
      <span key="rating" className="font-bold">
        {badge.rating.toFixed(1)}
      </span>
    ),
    badge.count !== null && (
      <span key="count" className="opacity-90">
        {badge.rating !== null ? "· " : ""}
        {badge.count.toLocaleString()} {badge.label}
      </span>
    ),
    badge.count === null && badge.rating !== null && badge.label && (
      <span key="label" className="opacity-90">
        {badge.label}
      </span>
    ),
  ].filter(Boolean);

  const inner = (
    <span
      className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm shadow-sm backdrop-blur-sm"
      style={{
        borderColor: effectiveColors?.border ? toCSS(effectiveColors.border) : undefined,
        backgroundColor: effectiveColors?.cardBackground
          ? toCSS(effectiveColors.cardBackground)
          : undefined,
        color: effectiveColors?.cardText ? toCSS(effectiveColors.cardText) : undefined,
      }}
    >
      <Star className="h-4 w-4 fill-yellow-400 text-yellow-400" aria-hidden="true" />
      {parts}
    </span>
  );

  if (badge.href) {
    return (
      <a
        href={badge.href}
        target="_blank"
        rel="noopener noreferrer"
        className="transition-transform hover:scale-[1.02]"
      >
        {inner}
      </a>
    );
  }
  return inner;
}

/** Auto-rotating one-card-at-a-time carousel. All cards stay in the DOM (SSR/SEO-safe);
 *  the track slides via transform. Auto-advance pauses on hover/focus and is disabled for
 *  prefers-reduced-motion. */
function ReviewsCarousel({
  items,
  effectiveColors,
  autoRotate,
  rotationSeconds,
}: {
  items: PublicTestimonial[];
  effectiveColors?: TestimonialColors;
  autoRotate: boolean;
  rotationSeconds: number;
}) {
  const count = items.length;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const reducedMotion = usePrefersReducedMotion();
  const touchStartX = useRef<number | null>(null);

  const go = useCallback(
    (next: number) => {
      if (count === 0) return;
      setIndex(((next % count) + count) % count);
    },
    [count],
  );

  // Keep the active index in range if the item list shrinks.
  useEffect(() => {
    if (index >= count) setIndex(0);
  }, [count, index]);

  // Auto-advance timer (off for reduced motion, while paused, or with a single card).
  useEffect(() => {
    if (!autoRotate || reducedMotion || paused || count <= 1) return;
    const id = setInterval(() => {
      setIndex((i) => (i + 1) % count);
    }, rotationSeconds * 1000);
    return () => { clearInterval(id); };
  }, [autoRotate, reducedMotion, paused, count, rotationSeconds]);

  const onTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartX.current;
    touchStartX.current = null;
    if (start === null) return;
    const delta = (e.changedTouches[0]?.clientX ?? start) - start;
    if (Math.abs(delta) < 40) return;
    go(index + (delta < 0 ? 1 : -1));
  };

  const multi = count > 1;

  return (
    <div
      className="relative"
      role="region"
      aria-roledescription="carousel"
      aria-label="Reviews"
      onMouseEnter={() => { setPaused(true); }}
      onMouseLeave={() => { setPaused(false); }}
      onFocus={() => { setPaused(true); }}
      onBlur={() => { setPaused(false); }}
    >
      <div className="overflow-hidden">
        <div
          className="flex"
          style={{
            transform: `translateX(-${String(index * 100)}%)`,
            transition: reducedMotion ? undefined : "transform 500ms ease",
          }}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          {items.map((item, i) => (
            <div
              key={`${item.authorName}-${String(i)}`}
              className="w-full shrink-0 px-2 sm:px-6"
              role="group"
              aria-roledescription="slide"
              aria-label={`${String(i + 1)} of ${String(count)}`}
              aria-hidden={i !== index}
            >
              <div className="mx-auto max-w-2xl">
                <TestimonialCard testimonial={item} effectiveColors={effectiveColors} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Polite announcer for assistive tech as the active slide changes. */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {`Review ${String(index + 1)} of ${String(count)}`}
      </div>

      {multi && (
        <>
          <button
            type="button"
            onClick={() => { go(index - 1); }}
            aria-label="Previous review"
            className="absolute left-0 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full border bg-background/70 shadow-sm backdrop-blur-sm transition-transform hover:scale-110"
            style={{
              borderColor: effectiveColors?.border ? toCSS(effectiveColors.border) : undefined,
              color: effectiveColors?.cardText ? toCSS(effectiveColors.cardText) : undefined,
            }}
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => { go(index + 1); }}
            aria-label="Next review"
            className="absolute right-0 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full border bg-background/70 shadow-sm backdrop-blur-sm transition-transform hover:scale-110"
            style={{
              borderColor: effectiveColors?.border ? toCSS(effectiveColors.border) : undefined,
              color: effectiveColors?.cardText ? toCSS(effectiveColors.cardText) : undefined,
            }}
          >
            <ChevronRight className="h-5 w-5" />
          </button>

          <div className="mt-6 flex justify-center gap-2">
            {items.map((item, i) => (
              <button
                key={`dot-${item.authorName}-${String(i)}`}
                type="button"
                onClick={() => { go(i); }}
                aria-label={`Go to review ${String(i + 1)}`}
                aria-current={i === index}
                className="h-2.5 rounded-full transition-all"
                style={{
                  width: i === index ? "1.5rem" : "0.625rem",
                  backgroundColor: effectiveColors?.primary
                    ? i === index
                      ? toCSS(effectiveColors.primary)
                      : withAlpha(effectiveColors.primary, 30)
                    : i === index
                      ? "currentColor"
                      : "rgba(120,120,120,0.35)",
                }}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function TestimonialsSection({
  testimonials: items = [],
  effectiveColors,
  displayMode = "grid",
  autoRotate = true,
  rotationSeconds = 6,
  badge = null,
}: TestimonialsSectionProps) {
  if (!items.length) {
    return <p className="text-muted-foreground">No testimonials added yet</p>;
  }

  return (
    <div>
      {badge && (
        <div className="mb-8 flex justify-center">
          <ReviewBadgeView badge={badge} effectiveColors={effectiveColors} />
        </div>
      )}

      {displayMode === "carousel" ? (
        <ReviewsCarousel
          items={items}
          effectiveColors={effectiveColors}
          autoRotate={autoRotate}
          rotationSeconds={rotationSeconds}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8">
          {items.map((testimonial, index) => (
            <TestimonialCard
              key={`${testimonial.authorName}-${String(index)}`}
              testimonial={testimonial}
              effectiveColors={effectiveColors}
            />
          ))}
        </div>
      )}
    </div>
  );
}
