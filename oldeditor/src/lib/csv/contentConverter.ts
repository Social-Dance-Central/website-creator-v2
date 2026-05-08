/**
 * @file contentConverter.ts
 * @description Converts CSV rows to Section content objects
 */

import type { SectionContent, GalleryImage } from "@/types/page";
import type { CSVRow } from "./types";

/**
 * Convert a CSV row to Section content based on type
 */
export function rowToSectionContent(row: CSVRow): SectionContent {
  const content: SectionContent = {};

  switch (row.type) {
    case "about":
      content.text = row.content || "";
      break;

    case "highlights":
      content.highlights = (row.content || "")
        .split(",")
        .map((text) => text.trim())
        .filter(Boolean)
        .map((text) => ({ text }));
      break;

    case "location":
      content.venueName = row.content || "";
      content.address = row.extra1 || "";
      content.city = row.extra2 || "";
      content.country = row.extra3 || "";
      break;

    case "info":
      // FAQ format: content=Q1, extra1=A1, extra2=Q2, extra3=A2
      content.items = [];
      if (row.content && row.extra1) {
        content.items.push({
          title: row.content,
          content: row.extra1,
        });
      }
      if (row.extra2 && row.extra3) {
        content.items.push({
          title: row.extra2,
          content: row.extra3,
        });
      }
      break;

    case "testimonials":
      content.testimonials = [
        {
          quote: row.content || "",
          author: row.extra1 || "",
          photo: row.extra2 || "",
          rating: parseInt(row.extra3 || "5", 10) || 5,
        },
      ];
      break;

    case "pricing":
      content.tiers = [
        {
          name: row.content || "Basic",
          price: row.extra1 || "$0",
          features: (row.extra2 || "")
            .split(",")
            .map((f) => f.trim())
            .filter(Boolean),
          ctaLabel: row.extra3 || "Get Started",
        },
      ];
      break;

    case "links":
      content.links = [
        {
          label: row.content || "Link",
          target: row.extra1 || "",
          type: row.extra2 || "url",
        },
      ];
      break;

    case "gallery": {
      const urls = (row.content || "").split(",").map((u) => u.trim()).filter(Boolean);
      content.images = urls.map((url): GalleryImage => ({
        url,
        altText: "",
        caption: "",
      }));
      break;
    }

    case "button": {
      content.buttonLabel = row.content || "Click Here";
      content.buttonTarget = row.extra1 || "";
      const buttonType = row.extra2?.toLowerCase();
      content.buttonType = (buttonType === "whatsapp" || buttonType === "scroll") ? buttonType : "url";
      content.buttonStyle = (row.extra3 as "primary" | "outline" | "secondary") || "primary";
      content.buttonAlignment = "center";
      break;
    }

    case "details":
      // Simple details: content as comma-separated dance styles
      content.danceStyles = (row.content || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      break;

    case "video":
      content.videoUrl = row.content || "";
      content.videoType = row.extra1 === "upload" ? "upload" : "youtube";
      content.caption = row.extra2 || "";
      break;

    case "image":
      content.image = row.content || "";
      content.altText = row.extra1 || "";
      content.caption = row.extra2 || "";
      break;

    case "downloads":
      content.files = [
        {
          url: row.content || "",
          name: row.extra1 || "Download",
          fileName: row.extra2 || "file",
          description: row.extra3 || "",
        },
      ];
      break;

    case "attributes":
      content.attributes = (row.content || "")
        .split(",")
        .map((a) => ({ label: a.trim() }))
        .filter((a) => a.label);
      break;

    case "form":
      content.formTitle = row.content || "Contact Us";
      content.formDescription = row.extra1 || "";
      content.submitLabel = row.extra2 || "Send Message";
      content.notificationEmail = row.extra3 || "";
      content.successMessage = "Thank you! Your message has been sent.";
      // Default fields - user can customize in editor
      content.fields = [
        { id: "name", label: "Name", type: "text", required: true },
        { id: "email", label: "Email", type: "email", required: true },
        { id: "message", label: "Message", type: "textarea", required: true },
      ];
      break;

    case "html_block":
      content.htmlContent = row.content || "";
      break;

    case "script":
      // Script content - can be external URL or inline code
      // For CSV import, we store as scriptContent; user can configure in editor
      content.scriptContent = row.content || "";
      break;

    case "ticket_tailor":
      // TicketTailor shortcode like [tt-event id="xxx" organizer="yyy"]
      content.ticketTailorShortcode = row.content || "";
      content.ticketTailorAlignment = (row.extra1 as "left" | "center" | "right") || "center";
      break;

    case "countdown": {
      // Countdown: content=date (YYYY-MM-DD), extra1=time (HH:MM), extra2=expired message, extra3=style
      content.countdownTargetDate = row.content || "";
      content.countdownTargetTime = row.extra1 || "00:00";
      content.countdownExpiredText = row.extra2 || "Event Started!";
      const validStyles = ["cards", "simple", "flip", "minimal", "circles", "underline"];
      content.countdownStyle = (validStyles.includes(row.extra3 || "") ? row.extra3 : "cards") as "cards" | "simple" | "flip" | "minimal" | "circles" | "underline";
      content.countdownAlignment = "center";
      break;
    }

    case "shortcode":
      // Shortcode: content=shortcode/embed code
      content.shortcodeContent = row.content || "";
      break;
  }

  return content;
}
