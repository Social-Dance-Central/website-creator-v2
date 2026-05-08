import { describe, it, expect } from 'vitest';
import { parseMarkdown } from '../markdownParser';

describe('markdownParser', () => {
  describe('parseMarkdown', () => {
    it('returns empty string for empty input', () => {
      expect(parseMarkdown('')).toBe('');
    });

    it('returns empty string for falsy input', () => {
      expect(parseMarkdown(undefined as any)).toBe('');
      expect(parseMarkdown(null as any)).toBe('');
    });

    it('converts # heading to h1', () => {
      const result = parseMarkdown('# Hello');
      expect(result).toContain('<h1>Hello</h1>');
    });

    it('converts ## heading to h2', () => {
      const result = parseMarkdown('## Subheading');
      expect(result).toContain('<h2>Subheading</h2>');
    });

    it('converts ### heading to h3', () => {
      const result = parseMarkdown('### Minor heading');
      expect(result).toContain('<h3>Minor heading</h3>');
    });

    it('converts **bold** text', () => {
      const result = parseMarkdown('This is **bold** text');
      expect(result).toContain('<strong>bold</strong>');
    });

    it('converts *italic* text', () => {
      const result = parseMarkdown('This is *italic* text');
      expect(result).toContain('<em>italic</em>');
    });

    it('converts [link text](url)', () => {
      const result = parseMarkdown('[Click](https://example.com)');
      expect(result).toContain('href="https://example.com"');
      expect(result).toContain('>Click</a>');
    });

    it('converts unordered lists', () => {
      const result = parseMarkdown('- Item 1\n- Item 2');
      expect(result).toContain('<li>Item 1</li>');
      expect(result).toContain('<li>Item 2</li>');
      expect(result).toContain('<ul>');
    });

    it('converts inline code', () => {
      const result = parseMarkdown('Use `code` here');
      expect(result).toContain('<code>code</code>');
    });

    it('converts horizontal rules', () => {
      const result = parseMarkdown('Above\n\n---\n\nBelow');
      expect(result).toContain('<hr>');
    });

    it('wraps text in paragraph tags', () => {
      const result = parseMarkdown('Simple text');
      expect(result).toContain('<p>');
    });

    it('bypasses parsing when content already has HTML', () => {
      const html = '<p>Already <strong>formatted</strong></p>';
      expect(parseMarkdown(html)).toBe(html);
    });

    it('bypasses parsing for div-based HTML', () => {
      const html = '<div>Content</div>';
      expect(parseMarkdown(html)).toBe(html);
    });

    it('converts double newlines to paragraph breaks', () => {
      const result = parseMarkdown('First paragraph\n\nSecond paragraph');
      expect(result).toContain('</p><p>');
    });
  });
});
