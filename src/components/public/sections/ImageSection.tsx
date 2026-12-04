import type { Section } from "@/types";
import { decodeEntities } from "@/lib/public/decode-entities";
import { useCtaAnchorProps } from "@/lib/public/cta-link";
import { CdnPicture } from "@/components/public/CdnPicture";
import { RichTextContent } from "@/components/shared/RichTextContent";
import { hasPlainText } from "@/lib/public/rich-text";
import { parseSimpleMarkdown } from "@/lib/public/simple-markdown";

const HTML_TAG_RE = /<\/?[a-z][\s\S]*>/i;

/**
 * Captions are rich HTML from the RichTextEditor. Legacy captions were plain
 * text (sometimes with imported entities like `&amp;`): decode those and run the
 * simple-markdown upgrade, wrapped in a <p> so RichTextContent passes it through
 * instead of escaping it a second time.
 */
function captionHtml(caption: string): string {
  return HTML_TAG_RE.test(caption) ? caption : `<p>${parseSimpleMarkdown(decodeEntities(caption))}</p>`;
}

interface ImageSectionProps {
  image?: string;
  caption?: string;
  /** Faded (70% opacity) caption. Defaults to true — the original look. */
  captionFaded?: boolean;
  altText?: string;
  linkType?: string;
  linkTarget?: string;
  /** All sections — needed so a section/page target resolves to the right route. */
  sections?: Section[];
  /** Full-bleed hero-replacement block: square the image corners (drop rounding). */
  bleed?: boolean;
}

export default function ImageSection({ image, caption, captionFaded = true, altText, linkType, linkTarget, sections, bleed = false }: ImageSectionProps) {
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
      {caption && hasPlainText(caption) && (
        <RichTextContent as="figcaption" html={captionHtml(caption)} className={`mt-3 text-center text-sm${captionFaded ? " opacity-70" : ""}`} />
      )}
    </figure>
  );
}
