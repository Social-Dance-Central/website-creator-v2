import {
  FileText, MapPin, Star, ListChecks, Image, Link2,
  HelpCircle, Tags, Code, Terminal, Brackets,
  LayoutGrid, Square, Columns, Video, Quote, DollarSign, Mail,
  Frame, Download, Newspaper, MousePointerClick, Ticket, Timer,
  Sparkles, LucideIcon
} from "lucide-react";

export interface SectionTypeConfig {
  value: string;
  label: string;
  icon: LucideIcon;
  description: string;
}

export const SECTION_TYPES: Record<string, SectionTypeConfig[]> = {
  content: [
    { value: "about", label: "About", icon: FileText, description: "Rich text content" },
    { value: "highlights", label: "Highlights", icon: Star, description: "Key points list" },
    { value: "info", label: "FAQ", icon: HelpCircle, description: "Accordion Q&A" },
    { value: "attributes", label: "Features", icon: Tags, description: "Feature badges" },
    { value: "testimonials", label: "Testimonials", icon: Quote, description: "Customer reviews" },
    { value: "blog", label: "Blog", icon: Newspaper, description: "Blog posts grid" },
    { value: "countdown", label: "Countdown", icon: Timer, description: "Event countdown timer" },
  ],
  media: [
    { value: "gallery", label: "Gallery", icon: Image, description: "Image grid" },
    { value: "image", label: "Image", icon: Frame, description: "Single image" },
    { value: "video", label: "Video", icon: Video, description: "YouTube/Vimeo/Upload" },
    { value: "downloads", label: "Downloads", icon: Download, description: "Downloadable files" },
    { value: "links", label: "Links", icon: Link2, description: "Button links" },
    { value: "button", label: "Button", icon: MousePointerClick, description: "Single CTA button" },
    { value: "enhanced_gallery", label: "Enhanced Gallery", icon: Sparkles, description: "Premium photo gallery" },
  ],
  venue: [
    { value: "location", label: "Location", icon: MapPin, description: "Venue info" },
    { value: "details", label: "Details", icon: ListChecks, description: "Styles, instructors" },
  ],
  commerce: [
    { value: "pricing", label: "Pricing", icon: DollarSign, description: "Pricing tiers" },
    { value: "form", label: "Contact Form", icon: Mail, description: "Collect inquiries" },
    { value: "ticket_tailor", label: "TicketTailor", icon: Ticket, description: "Ticket sales widget" },
  ],
  embed: [
    { value: "html_block", label: "HTML Block", icon: Code, description: "Custom HTML" },
    { value: "script", label: "Script", icon: Terminal, description: "Third-party scripts" },
    { value: "shortcode", label: "Shortcode", icon: Brackets, description: "Embed shortcodes" },
  ],
};

export const getSectionIcon = (type: string): LucideIcon => {
  for (const category of Object.values(SECTION_TYPES)) {
    const found = category.find(s => s.value === type);
    if (found) return found.icon;
  }
  return FileText;
};

export const getSectionLabel = (type: string): string => {
  for (const category of Object.values(SECTION_TYPES)) {
    const found = category.find(s => s.value === type);
    if (found) return found.label;
  }
  return type;
};

export const getLayoutIcon = (layout: string): LucideIcon => {
  switch (layout) {
    case "card": return Square;
    case "card-half": return Columns;
    case "full-width": return LayoutGrid;
    default: return Square;
  }
};
