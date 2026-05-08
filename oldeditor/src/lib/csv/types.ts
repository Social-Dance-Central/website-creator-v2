/**
 * @file types.ts
 * @description Type definitions for CSV parsing
 */

export interface CSVRow {
  type: string;
  label: string;
  layout?: string;
  content?: string;
  extra1?: string;
  extra2?: string;
  extra3?: string;
}

export type ErrorType = 'missing_field' | 'invalid_type' | 'invalid_layout' | 'content_warning';

export interface RowError {
  rowNumber: number;
  rowData: Partial<CSVRow>;
  errorType: ErrorType;
  field?: string;
  message: string;
  suggestion?: string;
}

export interface RowWarning {
  rowNumber: number;
  field: string;
  message: string;
}

export interface ParseResult {
  sections: import("@/types/page").Section[];
  errors: RowError[];
  warnings: RowWarning[];
  totalRows: number;
  skippedRows: number;
  successfulRows: number;
}

export const VALID_TYPES = [
  "about",
  "highlights",
  "location",
  "info",
  "testimonials",
  "pricing",
  "links",
  "gallery",
  "button",
  "details",
  "video",
  "image",
  "downloads",
  "attributes",
  "form",
  "html_block",
  "script",
  "ticket_tailor",
  "countdown",
  "shortcode",
] as const;

export const VALID_LAYOUTS = ["card", "card-half", "full-width"] as const;

export type ValidType = typeof VALID_TYPES[number];
export type ValidLayout = typeof VALID_LAYOUTS[number];
