import { decodeEntities } from "@/lib/public/decode-entities";

interface ImageSectionProps {
  image?: string;
  caption?: string;
  altText?: string;
}

export default function ImageSection({ image, caption, altText }: ImageSectionProps) {
  if (!image) {
    return (
      <div className="w-full h-48 bg-muted/20 rounded-lg flex items-center justify-center">
        <p className="text-muted-foreground">No image selected</p>
      </div>
    );
  }

  return (
    <figure className="w-full">
      <div className="relative overflow-hidden rounded-lg group">
        <img
          src={image}
          alt={altText ? decodeEntities(altText) : "Decorative image"}
          title={altText ? decodeEntities(altText) : undefined}
          loading="lazy"
          className="w-full h-auto object-cover transition-transform duration-300 group-hover:scale-[1.02]"
        />
      </div>
      {caption && (
        <figcaption className="mt-3 text-center text-sm opacity-70">{decodeEntities(caption)}</figcaption>
      )}
    </figure>
  );
}
