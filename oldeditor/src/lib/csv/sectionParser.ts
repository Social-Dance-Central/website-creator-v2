/**
 * @file sectionParser.ts
 * @description Main orchestrator for CSV to Section parsing
 */

import type { Section } from "@/types/page";
import type { CSVRow, RowError, RowWarning, ParseResult } from "./types";
import { VALID_TYPES, VALID_LAYOUTS } from "./types";
import { parseCSVString } from "./parseCSVString";
import { findClosestType, findClosestLayout } from "./fuzzyMatcher";
import { validateContent } from "./contentValidator";
import { rowToSectionContent } from "./contentConverter";

/**
 * Parse CSV file content and return Section objects with detailed validation
 */
export function parseCSVToSections(csvText: string, startingId: number = Date.now()): ParseResult {
  const { rows, skippedRows } = parseCSVString(csvText);
  const sections: Section[] = [];
  const errors: RowError[] = [];
  const warnings: RowWarning[] = [];

  rows.forEach((row: CSVRow, index: number) => {
    const rowNum = index + 2; // +2 for header row and 1-indexing

    // Validate required fields
    if (!row.type) {
      errors.push({
        rowNumber: rowNum,
        rowData: { ...row },
        errorType: 'missing_field',
        field: 'type',
        message: 'Missing required field "type"',
        suggestion: 'Add a valid section type like "about", "gallery", "location", etc.'
      });
      return;
    }

    if (!row.label) {
      errors.push({
        rowNumber: rowNum,
        rowData: { ...row },
        errorType: 'missing_field',
        field: 'label',
        message: 'Missing required field "label"',
        suggestion: 'Add a label to identify this section in the navigation menu'
      });
      return;
    }

    // Validate type with fuzzy matching
    if (!VALID_TYPES.includes(row.type as typeof VALID_TYPES[number])) {
      const suggestion = findClosestType(row.type);
      errors.push({
        rowNumber: rowNum,
        rowData: { ...row },
        errorType: 'invalid_type',
        field: 'type',
        message: `Invalid type "${row.type}"`,
        suggestion: suggestion 
          ? `Did you mean "${suggestion}"?` 
          : `Valid types: ${VALID_TYPES.join(", ")}`
      });
      return;
    }

    // Validate layout with fuzzy matching
    const layout = row.layout || "card";
    if (!VALID_LAYOUTS.includes(layout as typeof VALID_LAYOUTS[number])) {
      const suggestion = findClosestLayout(layout);
      errors.push({
        rowNumber: rowNum,
        rowData: { ...row },
        errorType: 'invalid_layout',
        field: 'layout',
        message: `Invalid layout "${layout}"`,
        suggestion: suggestion 
          ? `Did you mean "${suggestion}"?` 
          : `Valid layouts: ${VALID_LAYOUTS.join(", ")}`
      });
      return;
    }

    // Check for content warnings
    const contentWarnings = validateContent(row, rowNum);
    warnings.push(...contentWarnings);

    // Create section
    const section: Section = {
      id: startingId + index,
      type: row.type,
      label: row.label,
      layout: layout as "card" | "card-half" | "full-width",
      description: "",
      show: true,
      sort_order: sections.length,
      background_type: "default",
      content: rowToSectionContent(row),
    };

    sections.push(section);
  });

  return { 
    sections, 
    errors, 
    warnings,
    totalRows: rows.length,
    skippedRows,
    successfulRows: sections.length
  };
}

/**
 * Read a File object and parse its CSV content
 */
export async function parseCSVFile(file: File): Promise<ParseResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      const text = e.target?.result as string;
      if (!text) {
        reject(new Error("Failed to read file content"));
        return;
      }
      resolve(parseCSVToSections(text));
    };

    reader.onerror = () => {
      reject(new Error("Failed to read file"));
    };

    reader.readAsText(file);
  });
}
