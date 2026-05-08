import { describe, it, expect } from 'vitest';
import { parseSimpleMarkdown } from '../simpleMarkdown';

describe('simpleMarkdown', () => {
  describe('parseSimpleMarkdown', () => {
    it('returns empty string for empty input', () => {
      expect(parseSimpleMarkdown('')).toBe('');
    });

    it('returns empty string for falsy input', () => {
      expect(parseSimpleMarkdown(undefined as any)).toBe('');
      expect(parseSimpleMarkdown(null as any)).toBe('');
    });

    it('converts bold text (**text**)', () => {
      expect(parseSimpleMarkdown('Hello **world**')).toContain('<strong>world</strong>');
    });

    it('converts italic text (*text*)', () => {
      expect(parseSimpleMarkdown('Hello *world*')).toContain('<em>world</em>');
    });

    it('converts links [text](url)', () => {
      const result = parseSimpleMarkdown('[Click here](https://example.com)');
      expect(result).toContain('href="https://example.com"');
      expect(result).toContain('target="_blank"');
      expect(result).toContain('rel="noopener noreferrer"');
      expect(result).toContain('>Click here</a>');
    });

    it('escapes HTML to prevent XSS', () => {
      const result = parseSimpleMarkdown('<script>alert("xss")</script>');
      expect(result).not.toContain('<script>');
      expect(result).toContain('&lt;script&gt;');
    });

    it('escapes ampersands', () => {
      expect(parseSimpleMarkdown('salt & pepper')).toContain('salt &amp; pepper');
    });

    it('handles multiple markdown elements in one string', () => {
      const result = parseSimpleMarkdown('**Bold** and *italic* with [link](http://test.com)');
      expect(result).toContain('<strong>Bold</strong>');
      expect(result).toContain('<em>italic</em>');
      expect(result).toContain('href="http://test.com"');
    });

    it('returns plain text unchanged when no markdown', () => {
      expect(parseSimpleMarkdown('Just plain text')).toBe('Just plain text');
    });
  });
});
