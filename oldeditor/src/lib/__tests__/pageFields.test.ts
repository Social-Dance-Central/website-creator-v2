import { describe, it, expect } from 'vitest';
import {
  EDITOR_OWNED_FIELDS,
  DATE_FIELDS,
  normalizeForCompare,
  buildPageUpdatePayload,
} from '../pageFields';

describe('pageFields', () => {
  describe('normalizeForCompare', () => {
    it('normalizes date fields to ISO date string', () => {
      const result = normalizeForCompare('start_date', '2024-03-15T10:30:00.000Z');
      expect(result).toBe('2024-03-15');
    });

    it('normalizes end_date field', () => {
      const result = normalizeForCompare('end_date', '2024-12-31T23:59:59.999Z');
      expect(result).toBe('2024-12-31');
    });

    it('JSON.stringifies non-date fields', () => {
      expect(normalizeForCompare('title', 'My Page')).toBe('"My Page"');
    });

    it('JSON.stringifies objects', () => {
      const obj = { foo: 'bar' };
      expect(normalizeForCompare('sections', obj)).toBe(JSON.stringify(obj));
    });

    it('JSON.stringifies null for non-date fields', () => {
      expect(normalizeForCompare('title', null)).toBe('null');
    });

    it('handles invalid date string gracefully', () => {
      const result = normalizeForCompare('start_date', 'not-a-date');
      expect(result).toBe('"not-a-date"');
    });

    it('handles falsy date value', () => {
      const result = normalizeForCompare('start_date', '');
      expect(result).toBe('""');
    });
  });

  describe('buildPageUpdatePayload', () => {
    it('includes only allowlisted fields', () => {
      const page = { title: 'Test', id: '123', created_at: 'now', tagline: 'Hello' };
      const payload = buildPageUpdatePayload(page);
      expect(payload).toHaveProperty('title', 'Test');
      expect(payload).toHaveProperty('tagline', 'Hello');
      expect(payload).not.toHaveProperty('id');
      expect(payload).not.toHaveProperty('created_at');
    });

    it('skips undefined values', () => {
      const page = { title: 'Test', tagline: undefined };
      const payload = buildPageUpdatePayload(page);
      expect(payload).toHaveProperty('title', 'Test');
      expect(payload).not.toHaveProperty('tagline');
    });

    it('includes null values (only undefined is skipped)', () => {
      const page = { title: null };
      const payload = buildPageUpdatePayload(page);
      expect(payload).toHaveProperty('title', null);
    });
  });

  describe('constants', () => {
    it('DATE_FIELDS contains start_date and end_date', () => {
      expect(DATE_FIELDS).toEqual(['start_date', 'end_date']);
    });

    it('EDITOR_OWNED_FIELDS includes key fields', () => {
      expect(EDITOR_OWNED_FIELDS).toContain('title');
      expect(EDITOR_OWNED_FIELDS).toContain('sections');
      expect(EDITOR_OWNED_FIELDS).toContain('color_primary');
      expect(EDITOR_OWNED_FIELDS).toContain('github_repo_name');
    });

    it('EDITOR_OWNED_FIELDS includes color_secondary', () => {
      expect(EDITOR_OWNED_FIELDS).toContain('color_secondary');
    });

    it('EDITOR_OWNED_FIELDS excludes system fields', () => {
      const fields = [...EDITOR_OWNED_FIELDS];
      expect(fields).not.toContain('id');
      expect(fields).not.toContain('created_at');
      expect(fields).not.toContain('updated_at');
      expect(fields).not.toContain('owner_id');
      expect(fields).not.toContain('page_views');
    });
  });
});
