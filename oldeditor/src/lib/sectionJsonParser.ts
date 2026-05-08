/**
 * JSON Section Parser
 * Parses JSON backup files for complete section restore.
 */

import type { Section } from "@/types/page";

export interface JsonParseResult {
  sections: Section[];
  errors: string[];
  importVersion: string | null;
  exportDate: string | null;
}

/**
 * Validates that a section has the required fields.
 */
function validateSection(section: unknown, index: number): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  
  if (typeof section !== "object" || section === null) {
    errors.push(`Section ${index + 1}: Invalid section data`);
    return { valid: false, errors };
  }

  const s = section as Record<string, unknown>;

  // Required fields
  if (!s.type || typeof s.type !== "string") {
    errors.push(`Section ${index + 1}: Missing or invalid 'type' field`);
  }
  
  if (!s.label || typeof s.label !== "string") {
    errors.push(`Section ${index + 1}: Missing or invalid 'label' field`);
  }

  // Layout must be valid if present
  if (s.layout && !["card", "card-half", "full-width"].includes(s.layout as string)) {
    errors.push(`Section ${index + 1}: Invalid layout '${s.layout}' (must be card, card-half, or full-width)`);
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Parses JSON text into sections.
 * Supports both the full export format and a simple array of sections.
 */
export function parseJSONToSections(jsonText: string): JsonParseResult {
  const result: JsonParseResult = {
    sections: [],
    errors: [],
    importVersion: null,
    exportDate: null,
  };

  try {
    const parsed = JSON.parse(jsonText);

    // Check if it's our export format or a raw array
    let sectionsArray: unknown[];
    
    if (Array.isArray(parsed)) {
      // Raw array of sections
      sectionsArray = parsed;
    } else if (parsed && typeof parsed === "object") {
      // Check for our export format
      if (parsed.exportVersion && Array.isArray(parsed.sections)) {
        result.importVersion = parsed.exportVersion;
        result.exportDate = parsed.exportDate || null;
        sectionsArray = parsed.sections;
      } else if (parsed.sections && Array.isArray(parsed.sections)) {
        // Has sections array but no version
        sectionsArray = parsed.sections;
      } else {
        result.errors.push("Invalid JSON structure: expected an array of sections or an export object with 'sections' array");
        return result;
      }
    } else {
      result.errors.push("Invalid JSON: expected an array or object");
      return result;
    }

    // Validate and process each section
    for (let i = 0; i < sectionsArray.length; i++) {
      const section = sectionsArray[i];
      const { valid, errors } = validateSection(section, i);
      
      if (valid) {
        const s = section as Section;
        result.sections.push({
          ...s,
          // Ensure required fields have defaults
          layout: s.layout || "card",
          content: s.content || {},
        });
      } else {
        result.errors.push(...errors);
      }
    }

  } catch (e) {
    result.errors.push(`JSON parsing error: ${e instanceof Error ? e.message : "Invalid JSON"}`);
  }

  return result;
}

/**
 * Parses a JSON file for section import.
 */
export async function parseJSONFile(file: File): Promise<JsonParseResult> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    
    reader.onload = (e) => {
      const text = e.target?.result as string;
      resolve(parseJSONToSections(text));
    };

    reader.onerror = () => {
      resolve({
        sections: [],
        errors: ["Failed to read file"],
        importVersion: null,
        exportDate: null,
      });
    };

    reader.readAsText(file);
  });
}
