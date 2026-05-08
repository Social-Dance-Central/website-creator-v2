import { describe, it, expect } from 'vitest';
import {
  isLayoutAllowed,
  getAllowedLayouts,
  getDefaultLayout,
  getSectionTypesForLayout,
  ALLOWED_LAYOUTS,
  ALL_LAYOUTS,
} from '../sectionLayoutMatrix';

describe('sectionLayoutMatrix', () => {
  describe('isLayoutAllowed', () => {
    it('returns true for allowed layout', () => {
      expect(isLayoutAllowed('about', 'card')).toBe(true);
      expect(isLayoutAllowed('about', 'full-width')).toBe(true);
    });

    it('returns false for disallowed layout', () => {
      expect(isLayoutAllowed('video', 'card-half')).toBe(false);
      expect(isLayoutAllowed('pricing', 'card-half')).toBe(false);
    });

    it('returns true for unknown section type (permissive)', () => {
      expect(isLayoutAllowed('unknown-type', 'card')).toBe(true);
      expect(isLayoutAllowed('future-type', 'card-half')).toBe(true);
    });

    it('validates video section allows card and full-width only', () => {
      expect(isLayoutAllowed('video', 'card')).toBe(true);
      expect(isLayoutAllowed('video', 'full-width')).toBe(true);
      expect(isLayoutAllowed('video', 'card-half')).toBe(false);
    });

    it('validates button section allows all layouts', () => {
      expect(isLayoutAllowed('button', 'card')).toBe(true);
      expect(isLayoutAllowed('button', 'card-half')).toBe(true);
      expect(isLayoutAllowed('button', 'full-width')).toBe(true);
    });
  });

  describe('getAllowedLayouts', () => {
    it('returns correct layouts for about section', () => {
      expect(getAllowedLayouts('about')).toEqual(['card', 'card-half', 'full-width']);
    });

    it('returns all layouts for gallery', () => {
      expect(getAllowedLayouts('gallery')).toEqual(['card', 'card-half', 'full-width']);
    });

    it('returns ALL_LAYOUTS for unknown section type', () => {
      expect(getAllowedLayouts('nonexistent')).toEqual(ALL_LAYOUTS);
    });
  });

  describe('getDefaultLayout', () => {
    it('returns "card" for section types that support it', () => {
      expect(getDefaultLayout('about')).toBe('card');
      expect(getDefaultLayout('gallery')).toBe('card');
      expect(getDefaultLayout('form')).toBe('card');
    });

    it('returns "card" for unknown section types', () => {
      expect(getDefaultLayout('nonexistent')).toBe('card');
    });
  });

  describe('getSectionTypesForLayout', () => {
    it('returns all section types for "card" layout', () => {
      const types = getSectionTypesForLayout('card');
      expect(types).toContain('about');
      expect(types).toContain('gallery');
      expect(types).toContain('form');
      expect(types.length).toBe(Object.keys(ALLOWED_LAYOUTS).length);
    });

    it('returns only half-width compatible types for "card-half"', () => {
      const types = getSectionTypesForLayout('card-half');
      expect(types).toContain('about');
      expect(types).toContain('button');
      expect(types).toContain('gallery');
      expect(types).toContain('downloads');
      expect(types).not.toContain('video');
    });

    it('returns empty array for unknown layout', () => {
      expect(getSectionTypesForLayout('nonexistent-layout')).toEqual([]);
    });
  });

  describe('constants', () => {
    it('ALL_LAYOUTS has three layouts', () => {
      expect(ALL_LAYOUTS).toEqual(['card', 'card-half', 'full-width']);
    });
  });
});
