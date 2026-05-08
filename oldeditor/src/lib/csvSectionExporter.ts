/**
 * CSV Section Exporter
 * Converts page sections back to CSV format for backup/editing in spreadsheets.
 */

import type { Section, SectionContent, GalleryImage, DownloadFile } from "@/types/page";

/**
 * Escapes a CSV value by wrapping in quotes if it contains commas, quotes, or newlines.
 */
function escapeCSVValue(value: string): string {
  if (!value) return "";
  // If the value contains comma, quote, or newline, wrap it in quotes and escape internal quotes
  if (value.includes(",") || value.includes('"') || value.includes("\n")) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Converts a section's content to CSV row values based on section type.
 */
function sectionToCSVRow(section: Section): string {
  const content = (section.content || {}) as SectionContent;
  const type = section.type;
  const label = section.label || "";
  const layout = section.layout || "card";

  let col1 = ""; // content
  let col2 = ""; // extra1
  let col3 = ""; // extra2
  let col4 = ""; // extra3

  switch (type) {
    case "about":
      // Strip HTML tags for cleaner CSV export
      col1 = content.text?.replace(/<[^>]*>/g, "") || "";
      break;

    case "highlights":
      col1 = (content.highlights || []).join(",");
      break;

    case "location":
      col1 = content.venueName || "";
      col2 = content.address || "";
      col3 = content.city || "";
      col4 = content.country || "";
      break;

    case "info": {
      // Export first Q&A pair
      const items = content.items || [];
      if (items.length > 0) {
        col1 = items[0].title || "";
        col2 = items[0].content || "";
        if (items.length > 1) {
          col3 = items[1].title || "";
          col4 = items[1].content || "";
        }
      }
      break;
    }

    case "testimonials": {
      // Export first testimonial
      const testimonials = content.testimonials || [];
      if (testimonials.length > 0) {
        col1 = testimonials[0].quote || "";
        col2 = testimonials[0].author || "";
        col3 = testimonials[0].photo || "";
        col4 = testimonials[0].rating?.toString() || "";
      }
      break;
    }

    case "pricing": {
      // Export first tier
      const tiers = content.tiers || [];
      if (tiers.length > 0) {
        col1 = tiers[0].name || "";
        col2 = tiers[0].price || "";
        col3 = (tiers[0].features || []).join(",");
        col4 = tiers[0].ctaLabel || "";
      }
      break;
    }

    case "links": {
      // Export first link
      const links = content.links || [];
      if (links.length > 0) {
        col1 = links[0].label || "";
        col2 = links[0].target || "";
        col3 = links[0].type || "url";
      }
      break;
    }

    case "gallery": {
      // Export image URLs joined
      const images = content.images || [];
      const imageUrls = images.map((img: string | GalleryImage) =>
        typeof img === "string" ? img : img.url
      );
      col1 = imageUrls.join(",");
      break;
    }

    case "button":
      col1 = content.buttonLabel || "";
      col2 = content.buttonTarget || "";
      col3 = content.buttonType || "url";
      col4 = content.buttonStyle || "primary";
      break;

    case "video":
      col1 = content.videoUrl || "";
      col2 = content.videoType || "";
      col3 = content.caption || "";
      break;

    case "image":
      col1 = content.image || "";
      col2 = content.altText || "";
      col3 = content.caption || "";
      break;

    case "downloads": {
      // Export first file
      const files = content.files || [];
      if (files.length > 0) {
        const file = files[0] as DownloadFile;
        col1 = file.url || "";
        col2 = file.name || "";
        col3 = file.fileName || "";
        col4 = file.description || "";
      }
      break;
    }

    case "attributes": {
      // Export attribute labels joined
      const attributes = content.attributes || [];
      col1 = attributes.map((attr: { label: string }) => attr.label).join(",");
      break;
    }

    case "details":
      // Export dance styles
      col1 = (content.danceStyles || []).join(",");
      col2 = (content.instructors || []).join(",");
      col3 = (content.djs || []).join(",");
      col4 = content.dressCode || "";
      break;

    case "html_block":
      col1 = content.title || "";
      col2 = content.htmlContent || "";
      break;

    case "script":
      col1 = content.scriptContent || "";
      break;

    case "form":
      col1 = content.formTitle || "";
      col2 = content.formDescription || "";
      col3 = content.submitLabel || "";
      col4 = content.notificationEmail || "";
      break;

    case "ticket_tailor":
      col1 = content.ticketTailorShortcode || "";
      col2 = content.ticketTailorAlignment || "";
      break;

    default:
      // For unknown types, try to serialize content as JSON
      try {
        col1 = JSON.stringify(content);
      /* v8 ignore start -- unreachable: JSON.stringify does not throw on regular section content objects */
      } catch {
        col1 = "";
      }
      /* v8 ignore stop */
  }

  // Build the CSV row with escaped values
  return [
    escapeCSVValue(type),
    escapeCSVValue(label),
    escapeCSVValue(layout),
    escapeCSVValue(col1),
    escapeCSVValue(col2),
    escapeCSVValue(col3),
    escapeCSVValue(col4),
  ].join(",");
}

/**
 * Exports all sections to CSV format.
 * Returns a CSV string with header row and one row per section.
 */
export function exportSectionsToCSV(sections: Section[]): string {
  const header = "type,label,layout,content,extra1,extra2,extra3";
  const rows = sections.map(section => sectionToCSVRow(section));
  return [header, ...rows].join("\n");
}

/**
 * Triggers a CSV file download for the given sections.
 */
export function downloadSectionsAsCSV(sections: Section[], filename = "sections-export.csv"): void {
  const csvContent = exportSectionsToCSV(sections);
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
