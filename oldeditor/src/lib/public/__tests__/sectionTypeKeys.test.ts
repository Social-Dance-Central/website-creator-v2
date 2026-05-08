import { describe, it, expect } from 'vitest';
import { SECTION_TYPES, SECTION_TYPE_INFO } from '../sectionTypeKeys';

describe('sectionTypeKeys', () => {
  describe('SECTION_TYPES', () => {
    it('has expected section type constants', () => {
      expect(SECTION_TYPES.ABOUT).toBe('about');
      expect(SECTION_TYPES.GALLERY).toBe('gallery');
      expect(SECTION_TYPES.FORM).toBe('form');
      expect(SECTION_TYPES.BLOG).toBe('blog');
      expect(SECTION_TYPES.COUNTDOWN).toBe('countdown');
    });

    it('has all 20+ section types', () => {
      const types = Object.keys(SECTION_TYPES);
      expect(types.length).toBeGreaterThanOrEqual(20);
    });
  });

  describe('SECTION_TYPE_INFO', () => {
    it('has label and category for each section type', () => {
      const typeValues = Object.values(SECTION_TYPES);
      for (const type of typeValues) {
        expect(SECTION_TYPE_INFO[type]).toBeDefined();
        expect(SECTION_TYPE_INFO[type].label).toBeTruthy();
        expect(SECTION_TYPE_INFO[type].category).toBeTruthy();
      }
    });

    it('about section has correct metadata', () => {
      expect(SECTION_TYPE_INFO.about).toEqual({ label: 'About', category: 'Content' });
    });

    it('gallery section is in Media category', () => {
      expect(SECTION_TYPE_INFO.gallery.category).toBe('Media');
    });
  });
});
