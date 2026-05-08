/**
 * @file parseCSVString.ts
 * @description CSV text parsing utilities
 */

import type { CSVRow } from "./types";

/**
 * Parse a single CSV line, handling quoted fields with commas
 */
export function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];

    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += char;
    }
  }

  result.push(current);
  return result;
}

/**
 * Parse CSV string into rows
 */
export function parseCSVString(csvText: string): { rows: CSVRow[]; skippedRows: number } {
  const lines = csvText.trim().split("\n");
  if (lines.length < 2) return { rows: [], skippedRows: 0 };

  // Parse header
  const headers = parseCSVLine(lines[0]).map((h) => h.toLowerCase().trim());

  // Parse data rows
  const rows: CSVRow[] = [];
  let skippedRows = 0;

  for (let i = 1; i < lines.length; i++) {
    const values = parseCSVLine(lines[i]);
    if (values.length === 0 || values.every((v) => !v.trim())) {
      skippedRows++;
      continue;
    }

    const row: CSVRow = {
      type: "",
      label: "",
    };

    headers.forEach((header, index) => {
      const value = values[index]?.trim() || "";
      switch (header) {
        case "type":
          row.type = value.toLowerCase();
          break;
        case "label":
          row.label = value;
          break;
        case "layout":
          row.layout = value.toLowerCase();
          break;
        case "content":
          row.content = value;
          break;
        case "extra1":
          row.extra1 = value;
          break;
        case "extra2":
          row.extra2 = value;
          break;
        case "extra3":
          row.extra3 = value;
          break;
      }
    });

    rows.push(row);
  }

  return { rows, skippedRows };
}
