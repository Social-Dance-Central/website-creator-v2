import { ExternalLink, MessageCircle, ChevronDown } from "lucide-react";
import type { Section } from "@/types";
import { RichButtonLabel } from "@/components/shared/RichButtonLabel";
import { buildCtaAnchorProps } from "@/lib/public/cta-link";
import { usePreviewNav } from "@/components/public/PreviewNavContext";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";

interface LinkItem {
  label: string;
  type: string;
  target: string;
}

interface LinksSectionProps {
  links?: unknown[];
  /** All sections — needed so a section/page target resolves to the right route. */
  sections?: Section[];
}

function toLinkItem(item: unknown): LinkItem | null {
  if (typeof item !== "object" || item === null) return null;
  const obj = item as Record<string, unknown>;
  if (typeof obj.label !== "string" || typeof obj.target !== "string") return null;
  return {
    label: obj.label,
    type: typeof obj.type === "string" ? obj.type : "url",
    target: obj.target,
  };
}

function getIcon(type: string) {
  switch (type) {
    case "whatsapp":
      return <MessageCircle className="h-4 w-4 md:h-5 md:w-5 shrink-0" />;
    case "scroll":
      return <ChevronDown className="h-4 w-4 md:h-5 md:w-5 shrink-0" />;
    default:
      return <ExternalLink className="h-4 w-4 md:h-5 md:w-5 shrink-0" />;
  }
}

export default function LinksSection({ links = [], sections }: LinksSectionProps) {
  const previewNavigate = usePreviewNav();
  const previewDoc = usePreviewDocument();
  const items = links.map(toLinkItem).filter((x): x is LinkItem => x !== null);

  if (!items.length) {
    return <p className="text-muted-foreground text-sm md:text-base">No links added yet</p>;
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
      {items.map((link, index) => {
        const anchor = buildCtaAnchorProps(link.type, link.target, { previewNavigate, previewDoc, sections });
        const className =
          "w-full inline-flex items-center justify-start gap-2 md:gap-3 py-3 md:py-4 px-4 text-sm md:text-base rounded-lg border border-border bg-background hover:bg-muted hover:text-foreground transition-colors";
        const key = `${link.type}-${link.target}-${String(index)}`;
        return anchor ? (
          <a key={key} {...anchor} className={className}>
            {getIcon(link.type)}
            <RichButtonLabel label={link.label} className="truncate" />
          </a>
        ) : (
          <button key={key} type="button" className={className}>
            {getIcon(link.type)}
            <RichButtonLabel label={link.label} className="truncate" />
          </button>
        );
      })}
    </div>
  );
}
