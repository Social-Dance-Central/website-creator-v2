// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { escapeHtml, formatFieldValue } from '../htmlUtils';

describe('htmlUtils', () => {
  describe('escapeHtml', () => {
    it('escapes ampersands', () => {
      expect(escapeHtml('a & b')).toBe('a &amp; b');
    });

    it('escapes less than', () => {
      expect(escapeHtml('a < b')).toBe('a &lt; b');
    });

    it('escapes greater than', () => {
      expect(escapeHtml('a > b')).toBe('a &gt; b');
    });

    it('escapes double quotes', () => {
      expect(escapeHtml('a "b" c')).toBe('a &quot;b&quot; c');
    });

    it('escapes single quotes', () => {
      expect(escapeHtml("a 'b' c")).toBe('a &#039;b&#039; c');
    });

    it('handles multiple special characters', () => {
      expect(escapeHtml('<script>alert("xss")</script>')).toBe(
        '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'
      );
    });

    it('returns plain text unchanged', () => {
      expect(escapeHtml('Hello World')).toBe('Hello World');
    });
  });

  describe('formatFieldValue', () => {
    it('returns "Not provided" for null', () => {
      expect(formatFieldValue(null, 'text')).toBe('Not provided');
    });

    it('returns "Not provided" for undefined', () => {
      expect(formatFieldValue(undefined, 'text')).toBe('Not provided');
    });

    it('returns joined array for checkbox type', () => {
      expect(formatFieldValue(['Option A', 'Option B'], 'checkbox')).toBe('Option A, Option B');
    });

    it('returns "Yes" for truthy checkbox value', () => {
      expect(formatFieldValue(true, 'checkbox')).toBe('Yes');
    });

    it('returns "No" for falsy checkbox value', () => {
      expect(formatFieldValue(false, 'checkbox')).toBe('No');
    });

    it('formats date values', () => {
      const result = formatFieldValue('2024-03-15', 'date');
      expect(result).toContain('March');
      expect(result).toContain('15');
      expect(result).toContain('2024');
    });

    it('formats file object with name', () => {
      expect(formatFieldValue({ name: 'document.pdf' }, 'file')).toBe('File: document.pdf');
    });

    it('converts other values to string', () => {
      expect(formatFieldValue(42, 'number')).toBe('42');
    });

    it('converts string values to string', () => {
      expect(formatFieldValue('hello', 'text')).toBe('hello');
    });

    it('handles boolean for text type', () => {
      expect(formatFieldValue(true, 'text')).toBe('true');
    });

    it('handles non-name file object', () => {
      expect(formatFieldValue({ size: 1024 }, 'file')).toBe('[object Object]');
    });

    it('handles empty checkbox array', () => {
      expect(formatFieldValue([], 'checkbox')).toBe('');
    });

    it('handles invalid date string', () => {
      const result = formatFieldValue('not-a-date', 'date');
      // Date constructor returns "Invalid Date" for invalid strings
      // but toLocaleDateString might throw, so it falls back to String()
      expect(typeof result).toBe('string');
    });
  });
});
