import { describe, it, expect } from 'vitest';
import { validateContent } from '../contentValidator';

describe('contentValidator', () => {
  describe('validateContent', () => {
    // === Location section ===

    it('warns about missing location address', () => {
      const warnings = validateContent({ type: 'location', label: 'Venue', content: 'Hall' }, 2);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].field).toBe('address');
    });

    it('no warning when location has address', () => {
      const warnings = validateContent({ type: 'location', label: 'Venue', content: 'Hall', extra1: '123 St' }, 2);
      expect(warnings).toHaveLength(0);
    });

    it('warns when location address is whitespace only', () => {
      const warnings = validateContent({ type: 'location', label: 'Venue', content: 'Hall', extra1: '   ' }, 2);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].field).toBe('address');
    });

    // === Links section ===

    it('warns about missing links target URL', () => {
      const warnings = validateContent({ type: 'links', label: 'Links', content: 'Click' }, 2);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].field).toBe('target URL');
    });

    it('no warning when links has target URL', () => {
      const warnings = validateContent({ type: 'links', label: 'Links', content: 'Click', extra1: 'https://example.com' }, 2);
      expect(warnings).toHaveLength(0);
    });

    // === Gallery section ===

    it('warns about empty gallery', () => {
      const warnings = validateContent({ type: 'gallery', label: 'Gallery' }, 2);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].field).toBe('image URLs');
    });

    it('no warning when gallery has content', () => {
      const warnings = validateContent({ type: 'gallery', label: 'Gallery', content: 'https://img.jpg' }, 2);
      expect(warnings).toHaveLength(0);
    });

    // === Video section ===

    it('warns about missing video URL', () => {
      const warnings = validateContent({ type: 'video', label: 'Video' }, 2);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].field).toBe('video URL');
    });

    it('no warning when video has URL', () => {
      const warnings = validateContent({ type: 'video', label: 'Video', content: 'https://youtube.com/watch?v=abc' }, 2);
      expect(warnings).toHaveLength(0);
    });

    // === Button section ===

    it('warns about missing button target', () => {
      const warnings = validateContent({ type: 'button', label: 'CTA', content: 'Click' }, 2);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].field).toBe('target URL');
    });

    it('returns no warnings for valid button', () => {
      const warnings = validateContent({ type: 'button', label: 'CTA', content: 'Click', extra1: 'https://example.com' }, 2);
      expect(warnings).toHaveLength(0);
    });

    // === Image section ===

    it('warns about missing image URL', () => {
      const warnings = validateContent({ type: 'image', label: 'Photo' }, 2);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].field).toBe('image URL');
    });

    it('no warning when image has URL', () => {
      const warnings = validateContent({ type: 'image', label: 'Photo', content: 'https://img.jpg' }, 2);
      expect(warnings).toHaveLength(0);
    });

    // === Downloads section ===

    it('warns about missing download URL', () => {
      const warnings = validateContent({ type: 'downloads', label: 'Files' }, 2);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].field).toBe('file URL');
    });

    it('no warning when downloads has content', () => {
      const warnings = validateContent({ type: 'downloads', label: 'Files', content: 'https://file.pdf' }, 2);
      expect(warnings).toHaveLength(0);
    });

    // === Form section ===

    it('warns about missing form title', () => {
      const warnings = validateContent({ type: 'form', label: 'Contact' }, 3);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].field).toBe('form title');
      expect(warnings[0].message).toContain('Missing form title');
    });

    it('no warning when form has title', () => {
      const warnings = validateContent({ type: 'form', label: 'Contact', content: 'Contact Us' }, 3);
      expect(warnings).toHaveLength(0);
    });

    // === HTML block section ===

    it('warns about missing HTML content', () => {
      const warnings = validateContent({ type: 'html_block', label: 'Custom HTML' }, 4);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].field).toBe('HTML content');
      expect(warnings[0].message).toContain('Missing HTML content');
    });

    it('no warning when html_block has content', () => {
      const warnings = validateContent({ type: 'html_block', label: 'Custom HTML', content: '<div>Hello</div>' }, 4);
      expect(warnings).toHaveLength(0);
    });

    // === Script section ===

    it('warns about missing script content', () => {
      const warnings = validateContent({ type: 'script', label: 'Analytics' }, 5);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].field).toBe('script content');
      expect(warnings[0].message).toContain('Missing script');
    });

    it('no warning when script has content', () => {
      const warnings = validateContent({ type: 'script', label: 'Analytics', content: 'console.log("hi")' }, 5);
      expect(warnings).toHaveLength(0);
    });

    // === Ticket Tailor section ===

    it('warns about missing TicketTailor shortcode', () => {
      const warnings = validateContent({ type: 'ticket_tailor', label: 'Tickets' }, 6);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].field).toBe('shortcode');
      expect(warnings[0].message).toContain('Missing TicketTailor shortcode');
    });

    it('no warning when ticket_tailor has shortcode', () => {
      const warnings = validateContent({ type: 'ticket_tailor', label: 'Tickets', content: '[tt-event id="123"]' }, 6);
      expect(warnings).toHaveLength(0);
    });

    // === Countdown section ===

    it('warns about missing countdown date', () => {
      const warnings = validateContent({ type: 'countdown', label: 'Timer' }, 2);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].field).toBe('target date');
    });

    it('no warning when countdown has date', () => {
      const warnings = validateContent({ type: 'countdown', label: 'Timer', content: '2026-12-31' }, 2);
      expect(warnings).toHaveLength(0);
    });

    // === Shortcode section ===

    it('warns about missing shortcode content', () => {
      const warnings = validateContent({ type: 'shortcode', label: 'Embed' }, 7);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].field).toBe('shortcode content');
      expect(warnings[0].message).toContain('Missing shortcode content');
    });

    it('no warning when shortcode has content', () => {
      const warnings = validateContent({ type: 'shortcode', label: 'Embed', content: '<iframe src="..."></iframe>' }, 7);
      expect(warnings).toHaveLength(0);
    });

    // === Non-validated section types ===

    it('returns no warnings for about section', () => {
      const warnings = validateContent({ type: 'about', label: 'About', content: 'Text' }, 2);
      expect(warnings).toHaveLength(0);
    });

    it('returns no warnings for highlights section', () => {
      const warnings = validateContent({ type: 'highlights', label: 'Highlights' }, 2);
      expect(warnings).toHaveLength(0);
    });

    it('returns no warnings for details section', () => {
      const warnings = validateContent({ type: 'details', label: 'Details' }, 2);
      expect(warnings).toHaveLength(0);
    });

    // === General behavior ===

    it('includes row number in warnings', () => {
      const warnings = validateContent({ type: 'video', label: 'Video' }, 5);
      expect(warnings[0].rowNumber).toBe(5);
    });

    it('returns empty array for unknown section type', () => {
      const warnings = validateContent({ type: 'unknown_type', label: 'Unknown' }, 1);
      expect(warnings).toHaveLength(0);
    });
  });
});
