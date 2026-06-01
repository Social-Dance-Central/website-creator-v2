import { ExternalLink, MessageCircle, ChevronDown } from "lucide-react";
import { normalizeUrl, internalPathSlug } from "@/lib/public/url-utils";
import { usePreviewNav, type PreviewNavigate } from "@/components/public/PreviewNavContext";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";

interface LinkItem {
  label: string;
  type: string;
  target: string;
}

interface LinksSectionProps {
  links?: unknown[];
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

function handleLinkClick(
  link: LinkItem,
  previewNavigate: PreviewNavigate | null,
  previewDoc: Document,
) {
  switch (link.type) {
    case "url": {
      // In the editor preview, internal-page targets switch the preview pane.
      const slug = internalPathSlug(link.target);
      if (previewNavigate && slug !== null) {
        previewNavigate(slug || null);
        break;
      }
      window.open(normalizeUrl(link.target), "_blank");
      break;
    }
    case "whatsapp":
      window.open(`https://wa.me/${link.target.replace(/[^0-9]/g, "")}`, "_blank");
      break;
    case "scroll": {
      const element = previewDoc.getElementById(`section-${link.target}`);
      if (element) {
        element.scrollIntoView({ behavior: "smooth" });
      }
      break;
    }
    default:
      window.open(normalizeUrl(link.target), "_blank");
  }
}

export default function LinksSection({ links = [] }: LinksSectionProps) {
  const previewNavigate = usePreviewNav();
  const previewDoc = usePreviewDocument();
  const items = links.map(toLinkItem).filter((x): x is LinkItem => x !== null);

  if (!items.length) {
    return <p className="text-muted-foreground text-sm md:text-base">No links added yet</p>;
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
      {items.map((link, index) => (
        <button
          key={`${link.type}-${link.target}-${String(index)}`}
          type="button"
          onClick={() => { handleLinkClick(link, previewNavigate, previewDoc); }}
          className="w-full inline-flex items-center justify-start gap-2 md:gap-3 py-3 md:py-4 px-4 text-sm md:text-base rounded-lg border border-border bg-background hover:bg-muted hover:text-foreground transition-colors"
        >
          {getIcon(link.type)}
          <span className="truncate">{link.label}</span>
        </button>
      ))}
    </div>
  );
}
