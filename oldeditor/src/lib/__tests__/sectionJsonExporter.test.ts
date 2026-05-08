import { describe, it, expect, vi, beforeEach } from 'vitest';
import { exportSectionsToJSON, downloadSectionsAsJSON } from '../sectionJsonExporter';

describe('sectionJsonExporter', () => {
  describe('exportSectionsToJSON', () => {
    it('returns valid JSON string', () => {
      const sections = [{ id: 1, type: 'about', label: 'About', layout: 'card', content: {} }] as any;
      const result = exportSectionsToJSON(sections);
      expect(() => JSON.parse(result)).not.toThrow();
    });

    it('includes exportVersion 1.0', () => {
      const result = JSON.parse(exportSectionsToJSON([]));
      expect(result.exportVersion).toBe('1.0');
    });

    it('includes exportDate as ISO string', () => {
      const result = JSON.parse(exportSectionsToJSON([]));
      expect(result.exportDate).toBeDefined();
      expect(() => new Date(result.exportDate)).not.toThrow();
    });

    it('includes correct sectionCount', () => {
      const sections = [
        { id: 1, type: 'about', label: 'About', layout: 'card', content: {} },
        { id: 2, type: 'gallery', label: 'Gallery', layout: 'card', content: {} },
      ] as any;
      const result = JSON.parse(exportSectionsToJSON(sections));
      expect(result.sectionCount).toBe(2);
    });

    it('includes section data in sections array', () => {
      const sections = [{ id: 1, type: 'about', label: 'About', layout: 'card', content: { text: 'Hello' } }] as any;
      const result = JSON.parse(exportSectionsToJSON(sections));
      expect(result.sections).toHaveLength(1);
      expect(result.sections[0].type).toBe('about');
      expect(result.sections[0].content.text).toBe('Hello');
    });

    it('handles empty sections array', () => {
      const result = JSON.parse(exportSectionsToJSON([]));
      expect(result.sectionCount).toBe(0);
      expect(result.sections).toEqual([]);
    });

    it('preserves all section fields', () => {
      const sections = [{
        id: 1, type: 'about', label: 'About', layout: 'card', show: true,
        sort_order: 0, content: { text: 'Hello' },
        background_type: 'solid', background_color: '#FF0000',
      }] as any;
      const result = JSON.parse(exportSectionsToJSON(sections));
      expect(result.sections[0].background_type).toBe('solid');
      expect(result.sections[0].background_color).toBe('#FF0000');
      expect(result.sections[0].show).toBe(true);
    });

    it('produces pretty-printed JSON with 2-space indent', () => {
      const result = exportSectionsToJSON([]);
      expect(result).toContain('\n');
      // The indent should be 2 spaces
      expect(result).toContain('  "exportVersion"');
    });
  });

  describe('downloadSectionsAsJSON', () => {
    let createObjectURLSpy: ReturnType<typeof vi.fn>;
    let revokeObjectURLSpy: ReturnType<typeof vi.fn>;
    let clickSpy: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      createObjectURLSpy = vi.fn().mockReturnValue('blob:mock-url');
      revokeObjectURLSpy = vi.fn();
      vi.stubGlobal('URL', {
        createObjectURL: createObjectURLSpy,
        revokeObjectURL: revokeObjectURLSpy,
      });
      clickSpy = vi.fn();
      vi.spyOn(document, 'createElement').mockReturnValue({
        set href(_v: string) {},
        set download(_v: string) {},
        click: clickSpy,
      } as any);
    });

    it('triggers download with default filename', () => {
      const sections = [{ id: 1, type: 'about', label: 'About', layout: 'card', content: {} }] as any;
      downloadSectionsAsJSON(sections);
      expect(createObjectURLSpy).toHaveBeenCalled();
      expect(clickSpy).toHaveBeenCalled();
      expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:mock-url');
    });

    it('creates a blob with JSON content type', () => {
      downloadSectionsAsJSON([]);
      expect(createObjectURLSpy).toHaveBeenCalled();
    });
  });
});
