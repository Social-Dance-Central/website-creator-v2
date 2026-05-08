/**
 * @file index.ts
 * @description CSV parsing module - barrel exports
 */

// Types
export type { 
  CSVRow, 
  ErrorType, 
  RowError, 
  RowWarning, 
  ParseResult,
  ValidType,
  ValidLayout,
} from "./types";
export { VALID_TYPES, VALID_LAYOUTS } from "./types";

// Core parsing functions
export { parseCSVToSections, parseCSVFile } from "./sectionParser";
export { parseCSVString, parseCSVLine } from "./parseCSVString";

// Utilities
export { levenshteinDistance, findClosestType, findClosestLayout } from "./fuzzyMatcher";
export { validateContent } from "./contentValidator";
export { rowToSectionContent } from "./contentConverter";
