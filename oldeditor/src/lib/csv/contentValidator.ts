/**
 * @file contentValidator.ts
 * @description Validation logic for section content
 */

import type { CSVRow, RowWarning } from "./types";

/**
 * Validate content and return warnings for potentially problematic sections
 */
export function validateContent(row: CSVRow, rowNumber: number): RowWarning[] {
  const warnings: RowWarning[] = [];

  switch (row.type) {
    case "location":
      if (!row.extra1?.trim()) {
        warnings.push({
          rowNumber,
          field: "address",
          message: "Missing address - location section may appear incomplete"
        });
      }
      break;

    case "links":
      if (!row.extra1?.trim()) {
        warnings.push({
          rowNumber,
          field: "target URL",
          message: "Missing URL - link won't navigate anywhere"
        });
      }
      break;

    case "gallery":
      if (!row.content?.trim()) {
        warnings.push({
          rowNumber,
          field: "image URLs",
          message: "No image URLs provided - gallery will be empty"
        });
      }
      break;

    case "video":
      if (!row.content?.trim()) {
        warnings.push({
          rowNumber,
          field: "video URL",
          message: "Missing video URL - video won't play"
        });
      }
      break;

    case "button":
      if (!row.extra1?.trim()) {
        warnings.push({
          rowNumber,
          field: "target URL",
          message: "Missing button target - button won't navigate anywhere"
        });
      }
      break;

    case "image":
      if (!row.content?.trim()) {
        warnings.push({
          rowNumber,
          field: "image URL",
          message: "Missing image URL - image won't display"
        });
      }
      break;

    case "downloads":
      if (!row.content?.trim()) {
        warnings.push({
          rowNumber,
          field: "file URL",
          message: "Missing file URL - download won't work"
        });
      }
      break;

    case "form":
      if (!row.content?.trim()) {
        warnings.push({
          rowNumber,
          field: "form title",
          message: "Missing form title - form may appear untitled"
        });
      }
      break;

    case "html_block":
      if (!row.content?.trim()) {
        warnings.push({
          rowNumber,
          field: "HTML content",
          message: "Missing HTML content - block will be empty"
        });
      }
      break;

    case "script":
      if (!row.content?.trim()) {
        warnings.push({
          rowNumber,
          field: "script content",
          message: "Missing script URL or code - no script will execute"
        });
      }
      break;

    case "ticket_tailor":
      if (!row.content?.trim()) {
        warnings.push({
          rowNumber,
          field: "shortcode",
          message: "Missing TicketTailor shortcode - widget won't display"
        });
      }
      break;

    case "countdown":
      if (!row.content?.trim()) {
        warnings.push({
          rowNumber,
          field: "target date",
          message: "Missing target date - countdown won't display"
        });
      }
      break;

    case "shortcode":
      if (!row.content?.trim()) {
        warnings.push({
          rowNumber,
          field: "shortcode content",
          message: "Missing shortcode content - section will be empty"
        });
      }
      break;
  }

  return warnings;
}
