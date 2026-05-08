/**
 * JSON Section Exporter
 * Exports complete section data for full backup/restore with zero data loss.
 */

import type { Section } from "@/types/page";

/**
 * Export data structure with version info for future compatibility.
 */
export interface SectionExportData {
  exportVersion: "1.0";
  exportDate: string;
  sectionCount: number;
  sections: Section[];
}

/**
 * Exports sections to a complete JSON backup format.
 * Preserves ALL section data including content, settings, and metadata.
 */
export function exportSectionsToJSON(sections: Section[]): string {
  const exportData: SectionExportData = {
    exportVersion: "1.0",
    exportDate: new Date().toISOString(),
    sectionCount: sections.length,
    sections: sections.map(section => ({
      ...section,
      // Ensure all fields are included
    })),
  };

  return JSON.stringify(exportData, null, 2);
}

/**
 * Triggers a JSON file download for complete section backup.
 */
export function downloadSectionsAsJSON(sections: Section[], filename = "sections-backup.json"): void {
  const jsonContent = exportSectionsToJSON(sections);
  const blob = new Blob([jsonContent], { type: "application/json;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
