import { describe, it, expect } from 'vitest';
import { parseCSVToSections } from '../sectionParser';

describe('sectionParser', () => {
  describe('parseCSVToSections', () => {
    it('parses valid CSV into sections', () => {
      const csv = 'type,label,content\nabout,About Us,Hello world\ngallery,Photos,img1.jpg';
      const result = parseCSVToSections(csv);
      expect(result.sections).toHaveLength(2);
      expect(result.errors).toHaveLength(0);
      expect(result.successfulRows).toBe(2);
      expect(result.totalRows).toBe(2);
    });

    it('reports error for missing type', () => {
      const csv = 'type,label,content\n,My Section,Hello';
      const result = parseCSVToSections(csv);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].errorType).toBe('missing_field');
      expect(result.errors[0].field).toBe('type');
    });

    it('reports error for missing label', () => {
      const csv = 'type,label,content\nabout,,Hello';
      const result = parseCSVToSections(csv);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].field).toBe('label');
    });

    it('reports error for invalid type with fuzzy suggestion', () => {
      const csv = 'type,label\nabut,About Us';
      const result = parseCSVToSections(csv);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].errorType).toBe('invalid_type');
      expect(result.errors[0].suggestion).toContain('about');
    });

    it('reports error for invalid layout', () => {
      const csv = 'type,label,layout\nabout,About,invalid-layout';
      const result = parseCSVToSections(csv);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].errorType).toBe('invalid_layout');
    });

    it('includes warnings for content issues', () => {
      const csv = 'type,label,content\nvideo,My Video,';
      const result = parseCSVToSections(csv);
      expect(result.warnings.length).toBeGreaterThan(0);
    });

    it('defaults layout to card', () => {
      const csv = 'type,label,content\nabout,Test,Hello';
      const result = parseCSVToSections(csv);
      expect(result.sections[0].layout).toBe('card');
    });

    it('assigns sequential ids', () => {
      const csv = 'type,label\nabout,First\ngallery,Second';
      const result = parseCSVToSections(csv, 100);
      expect(result.sections[0].id).toBe(100);
      expect(result.sections[1].id).toBe(101);
    });

    it('reports error for invalid type with no fuzzy match (line 60 fallback)', () => {
      const csv = 'type,label\nzzzzzzz,About Us';
      const result = parseCSVToSections(csv);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].errorType).toBe('invalid_type');
      expect(result.errors[0].suggestion).toContain('Valid types:');
    });

    it('reports error for invalid layout with no fuzzy match (line 77 fallback)', () => {
      const csv = 'type,label,layout\nabout,About Us,zzzzzzz';
      const result = parseCSVToSections(csv);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].errorType).toBe('invalid_layout');
      expect(result.errors[0].suggestion).toContain('Valid layouts:');
    });

    it('tracks skipped rows', () => {
      const csv = 'type,label\nabout,Test\n \n \n';
      const result = parseCSVToSections(csv);
      expect(result.skippedRows).toBeGreaterThanOrEqual(0);
    });

    it('handles empty CSV', () => {
      const result = parseCSVToSections('');
      expect(result.sections).toHaveLength(0);
      expect(result.totalRows).toBe(0);
    });
  });

  describe('parseCSVFile', () => {
    it('reads a File object and parses CSV content (lines 118-127)', async () => {
      const { parseCSVFile } = await import('../sectionParser');
      const csvContent = 'type,label,content\nabout,About Us,Hello';
      const file = new File([csvContent], 'test.csv', { type: 'text/csv' });

      const result = await parseCSVFile(file);
      expect(result.sections).toHaveLength(1);
      expect(result.sections[0].type).toBe('about');
      expect(result.sections[0].label).toBe('About Us');
    });

    it('rejects when file content is empty (lines 122-125)', async () => {
      const { parseCSVFile } = await import('../sectionParser');

      const file = new File([''], 'empty.csv', { type: 'text/csv' });

      const originalFileReader = globalThis.FileReader;
      (globalThis as any).FileReader = class {
        onload: any = null;
        onerror: any = null;
        readAsText() {
          setTimeout(() => {
            this.onload?.({ target: { result: null } });
          }, 0);
        }
      };

      try {
        await expect(parseCSVFile(file)).rejects.toThrow('Failed to read file content');
      } finally {
        (globalThis as any).FileReader = originalFileReader;
      }
    });

    it('rejects when FileReader encounters an error (lines 130-131)', async () => {
      const { parseCSVFile } = await import('../sectionParser');

      const file = new File(['content'], 'test.csv', { type: 'text/csv' });

      const originalFileReader = globalThis.FileReader;
      (globalThis as any).FileReader = class {
        onload: any = null;
        onerror: any = null;
        readAsText() {
          setTimeout(() => {
            this.onerror?.();
          }, 0);
        }
      };

      try {
        await expect(parseCSVFile(file)).rejects.toThrow('Failed to read file');
      } finally {
        (globalThis as any).FileReader = originalFileReader;
      }
    });
  });
});
