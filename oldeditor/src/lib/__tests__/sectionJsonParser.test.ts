import { describe, it, expect } from 'vitest';
import { parseJSONToSections } from '../sectionJsonParser';

describe('sectionJsonParser', () => {
  describe('parseJSONToSections', () => {
    it('parses full export format', () => {
      const json = JSON.stringify({
        exportVersion: '1.0',
        exportDate: '2024-01-01',
        sectionCount: 1,
        sections: [{ type: 'about', label: 'About', layout: 'card', content: { text: 'Hello' } }],
      });
      const result = parseJSONToSections(json);
      expect(result.sections).toHaveLength(1);
      expect(result.importVersion).toBe('1.0');
      expect(result.exportDate).toBe('2024-01-01');
      expect(result.errors).toHaveLength(0);
    });

    it('parses raw array of sections', () => {
      const json = JSON.stringify([
        { type: 'about', label: 'About', layout: 'card', content: {} },
      ]);
      const result = parseJSONToSections(json);
      expect(result.sections).toHaveLength(1);
      expect(result.importVersion).toBeNull();
    });

    it('returns error for invalid JSON', () => {
      const result = parseJSONToSections('not valid json {{{');
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0]).toContain('JSON parsing error');
      expect(result.sections).toHaveLength(0);
    });

    it('returns error for missing type field', () => {
      const json = JSON.stringify([{ label: 'Test', layout: 'card' }]);
      const result = parseJSONToSections(json);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0]).toContain("'type'");
    });

    it('returns error for missing label field', () => {
      const json = JSON.stringify([{ type: 'about', layout: 'card' }]);
      const result = parseJSONToSections(json);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0]).toContain("'label'");
    });

    it('returns error for invalid layout', () => {
      const json = JSON.stringify([{ type: 'about', label: 'About', layout: 'invalid' }]);
      const result = parseJSONToSections(json);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0]).toContain('Invalid layout');
    });

    it('defaults layout to card when missing', () => {
      const json = JSON.stringify([{ type: 'about', label: 'About', content: {} }]);
      const result = parseJSONToSections(json);
      expect(result.sections[0].layout).toBe('card');
    });

    it('defaults content to empty object when missing', () => {
      const json = JSON.stringify([{ type: 'about', label: 'About' }]);
      const result = parseJSONToSections(json);
      expect(result.sections[0].content).toEqual({});
    });

    it('handles object with sections array but no version', () => {
      const json = JSON.stringify({
        sections: [{ type: 'about', label: 'About', content: {} }],
      });
      const result = parseJSONToSections(json);
      expect(result.sections).toHaveLength(1);
      expect(result.importVersion).toBeNull();
    });

    it('returns error for invalid structure (object without sections)', () => {
      const json = JSON.stringify({ foo: 'bar' });
      const result = parseJSONToSections(json);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0]).toContain('Invalid JSON structure');
    });

    it('returns error for primitive JSON value', () => {
      const result = parseJSONToSections('"just a string"');
      expect(result.errors.length).toBeGreaterThan(0);
    });

    it('validates invalid section data (non-object)', () => {
      const json = JSON.stringify([null, 42, 'string']);
      const result = parseJSONToSections(json);
      expect(result.errors.length).toBe(3);
    });

    it('round-trips with exportSectionsToJSON format', () => {
      const exportJson = JSON.stringify({
        exportVersion: '1.0',
        exportDate: '2024-01-01',
        sectionCount: 2,
        sections: [
          { type: 'about', label: 'About', layout: 'card', content: { text: 'Hello' } },
          { type: 'gallery', label: 'Gallery', layout: 'full-width', content: { images: [] } },
        ],
      });
      const result = parseJSONToSections(exportJson);
      expect(result.sections).toHaveLength(2);
      expect(result.errors).toHaveLength(0);
      expect(result.sections[0].type).toBe('about');
      expect(result.sections[1].layout).toBe('full-width');
    });

    it('handles multiple errors in one parse', () => {
      const json = JSON.stringify([
        { label: 'No Type' },
        { type: 'about' },
      ]);
      const result = parseJSONToSections(json);
      expect(result.errors.length).toBeGreaterThanOrEqual(2);
    });

    it('handles export format without exportDate (line 71)', () => {
      const json = JSON.stringify({
        exportVersion: '1.0',
        sections: [{ type: 'about', label: 'About', content: {} }],
      });
      const result = parseJSONToSections(json);
      expect(result.sections).toHaveLength(1);
      expect(result.importVersion).toBe('1.0');
      expect(result.exportDate).toBeNull();
    });
  });

  describe('parseJSONFile', () => {
    it('reads a File object and parses JSON content (lines 114-119)', async () => {
      const { parseJSONFile } = await import('../sectionJsonParser');
      const jsonContent = JSON.stringify([
        { type: 'about', label: 'About', layout: 'card', content: { text: 'Hello' } },
      ]);
      const file = new File([jsonContent], 'test.json', { type: 'application/json' });

      const result = await parseJSONFile(file);
      expect(result.sections).toHaveLength(1);
      expect(result.sections[0].type).toBe('about');
      expect(result.errors).toHaveLength(0);
    });

    it('handles FileReader error (lines 122-123)', async () => {
      const { parseJSONFile } = await import('../sectionJsonParser');

      const file = new File(['content'], 'test.json', { type: 'application/json' });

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
        const result = await parseJSONFile(file);
        expect(result.sections).toHaveLength(0);
        expect(result.errors).toContain('Failed to read file');
        expect(result.importVersion).toBeNull();
        expect(result.exportDate).toBeNull();
      } finally {
        (globalThis as any).FileReader = originalFileReader;
      }
    });

    it('handles invalid JSON in file (line 131)', async () => {
      const { parseJSONFile } = await import('../sectionJsonParser');
      const file = new File(['not valid json'], 'bad.json', { type: 'application/json' });

      const result = await parseJSONFile(file);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0]).toContain('JSON parsing error');
    });
  });
});
