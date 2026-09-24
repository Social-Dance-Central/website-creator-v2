import type { Section } from "@/types";
import { decodeEntities } from "@/lib/public/decode-entities";
import { useCtaAnchorProps } from "@/lib/public/cta-link";
import { CdnPicture } from "@/components/public/CdnPicture";

interface ImageSectionProps {
  image?: string;
  caption?: string;
  altText?: string;
  linkType?: string;
  linkTarget?: string;
  /** All sections — needed so a section/page target resolves to the right route. */
  sections?: Section[];
  /** Full-bleed hero-replacement block: square the image corners (drop rounding). */
  bleed?: boolean;
}

export default function ImageSection({ image, caption, altText, linkType, linkTarget, sections, bleed = false }: ImageSectionProps) {
  // Real anchor (scroll / external / internal); editor preview intercepts the click.
  const anchor = useCtaAnchorProps(linkType, linkTarget, sections);

  if (!image) {
    return (
      <div className="w-full h-48 bg-muted/20 rounded-lg flex items-center justify-center">
        <p className="text-muted-foreground">No image selected</p>
      </div>
    );
  }

  const imageBox = (
    <div className={`relative overflow-hidden group ${bleed ? "" : "rounded-lg"}`}>
      <CdnPicture
        url={image}
        displayWidth={1200}
        widths={[400, 800, 1200, 1600]}
        sizes="(min-width: 768px) 768px, 100vw"
        alt={altText ? decodeEntities(altText) : "Decorative image"}
        title={altText ? decodeEntities(altText) : undefined}
        loading="lazy"
        decoding="async"
        className="w-full h-auto object-cover transition-transform duration-300 group-hover:scale-[1.02]"
      />
    </div>
  );

  return (
    <figure className="w-full">
      {anchor ? (
        <a {...anchor} className="block cursor-pointer" aria-label={altText ? decodeEntities(altText) : "Image link"}>
          {imageBox}
        </a>
      ) : (
        imageBox
      )}
      {caption && (
        <figcaption className="mt-3 text-center text-sm opacity-70">{decodeEntities(caption)}</figcaption>
      )}
    </figure>
  );
}
