import { describe, it, expect } from 'vitest';
import { rowToSectionContent } from '../contentConverter';

describe('contentConverter', () => {
  describe('rowToSectionContent', () => {
    it('converts about row to text content', () => {
      const result = rowToSectionContent({ type: 'about', label: 'About', content: 'Hello world' });
      expect(result.text).toBe('Hello world');
    });

    it('converts highlights row to highlights array', () => {
      const result = rowToSectionContent({ type: 'highlights', label: 'Features', content: 'Fast, Easy, Powerful' });
      expect(result.highlights).toHaveLength(3);
      expect(result.highlights![0].text).toBe('Fast');
    });

    it('converts location row to venue fields', () => {
      const result = rowToSectionContent({
        type: 'location', label: 'Venue', content: 'Dance Hall',
        extra1: '123 Main St', extra2: 'NYC', extra3: 'US',
      });
      expect(result.venueName).toBe('Dance Hall');
      expect(result.address).toBe('123 Main St');
      expect(result.city).toBe('NYC');
      expect(result.country).toBe('US');
    });

    it('converts info row to FAQ items', () => {
      const result = rowToSectionContent({
        type: 'info', label: 'FAQ', content: 'Q1', extra1: 'A1', extra2: 'Q2', extra3: 'A2',
      });
      expect(result.items).toHaveLength(2);
      expect(result.items![0].title).toBe('Q1');
      expect(result.items![0].content).toBe('A1');
    });

    it('converts pricing row to tiers', () => {
      const result = rowToSectionContent({
        type: 'pricing', label: 'Pricing', content: 'Pro',
        extra1: '$99', extra2: 'Feature A, Feature B', extra3: 'Buy Now',
      });
      expect(result.tiers).toHaveLength(1);
      expect(result.tiers![0].name).toBe('Pro');
      expect(result.tiers![0].price).toBe('$99');
      expect(result.tiers![0].features).toHaveLength(2);
    });

    it('converts gallery row to image array', () => {
      const result = rowToSectionContent({
        type: 'gallery', label: 'Gallery', content: 'img1.jpg, img2.jpg',
      });
      expect(result.images).toHaveLength(2);
      expect(result.images![0]).toEqual({ url: 'img1.jpg', altText: '', caption: '' });
    });

    it('converts button row', () => {
      const result = rowToSectionContent({
        type: 'button', label: 'CTA', content: 'Sign Up',
        extra1: 'https://example.com', extra2: 'url', extra3: 'primary',
      });
      expect(result.buttonLabel).toBe('Sign Up');
      expect(result.buttonTarget).toBe('https://example.com');
      expect(result.buttonType).toBe('url');
    });

    it('converts button with whatsapp type', () => {
      const result = rowToSectionContent({
        type: 'button', label: 'CTA', content: 'Chat', extra2: 'whatsapp',
      });
      expect(result.buttonType).toBe('whatsapp');
    });

    it('converts testimonials row', () => {
      const result = rowToSectionContent({
        type: 'testimonials', label: 'Reviews', content: 'Great!',
        extra1: 'Jane', extra2: 'photo.jpg', extra3: '4',
      });
      expect(result.testimonials![0].quote).toBe('Great!');
      expect(result.testimonials![0].author).toBe('Jane');
      expect(result.testimonials![0].rating).toBe(4);
    });

    it('converts video row', () => {
      const result = rowToSectionContent({
        type: 'video', label: 'Video', content: 'https://youtube.com/watch?v=123',
        extra1: 'youtube', extra2: 'My video',
      });
      expect(result.videoUrl).toBe('https://youtube.com/watch?v=123');
      expect(result.videoType).toBe('youtube');
      expect(result.caption).toBe('My video');
    });

    it('converts image row', () => {
      const result = rowToSectionContent({
        type: 'image', label: 'Photo', content: 'photo.jpg',
        extra1: 'Alt text', extra2: 'Caption',
      });
      expect(result.image).toBe('photo.jpg');
      expect(result.altText).toBe('Alt text');
      expect(result.caption).toBe('Caption');
    });

    it('converts links row', () => {
      const result = rowToSectionContent({
        type: 'links', label: 'Links', content: 'Visit Us',
        extra1: 'https://example.com',
      });
      expect(result.links![0].label).toBe('Visit Us');
      expect(result.links![0].target).toBe('https://example.com');
    });

    it('converts details row to dance styles', () => {
      const result = rowToSectionContent({
        type: 'details', label: 'Details', content: 'Salsa, Bachata, Kizomba',
      });
      expect(result.danceStyles).toEqual(['Salsa', 'Bachata', 'Kizomba']);
    });

    it('converts form row', () => {
      const result = rowToSectionContent({
        type: 'form', label: 'Contact', content: 'Contact Us',
        extra1: 'Send us a message', extra2: 'Submit', extra3: 'test@example.com',
      });
      expect(result.formTitle).toBe('Contact Us');
      expect(result.fields).toBeDefined();
      expect(result.fields!.length).toBeGreaterThan(0);
    });

    it('converts countdown row', () => {
      const result = rowToSectionContent({
        type: 'countdown', label: 'Timer', content: '2025-12-31',
        extra1: '23:59', extra2: 'Done!', extra3: 'cards',
      });
      expect(result.countdownTargetDate).toBe('2025-12-31');
      expect(result.countdownTargetTime).toBe('23:59');
      expect(result.countdownExpiredText).toBe('Done!');
      expect(result.countdownStyle).toBe('cards');
    });

    it('converts downloads row', () => {
      const result = rowToSectionContent({
        type: 'downloads', label: 'Files', content: 'file.pdf',
        extra1: 'My File', extra2: 'document.pdf', extra3: 'A description',
      });
      expect(result.files![0].url).toBe('file.pdf');
      expect(result.files![0].name).toBe('My File');
    });

    it('returns empty content for unknown type', () => {
      const result = rowToSectionContent({ type: 'unknown', label: 'Test' });
      expect(result).toEqual({});
    });

    // --- Coverage for uncovered lines 137-141 (attributes) ---
    it('converts attributes row to attributes array', () => {
      const result = rowToSectionContent({
        type: 'attributes', label: 'Attributes', content: 'Beginner, Intermediate, Advanced',
      });
      expect(result.attributes).toHaveLength(3);
      expect(result.attributes![0]).toEqual({ label: 'Beginner' });
      expect(result.attributes![1]).toEqual({ label: 'Intermediate' });
      expect(result.attributes![2]).toEqual({ label: 'Advanced' });
    });

    it('converts attributes row with empty content', () => {
      const result = rowToSectionContent({
        type: 'attributes', label: 'Attributes', content: '',
      });
      expect(result.attributes).toEqual([]);
    });

    it('filters empty attributes labels', () => {
      const result = rowToSectionContent({
        type: 'attributes', label: 'Attributes', content: 'Beginner, , Advanced',
      });
      expect(result.attributes).toHaveLength(2);
      expect(result.attributes![0]).toEqual({ label: 'Beginner' });
      expect(result.attributes![1]).toEqual({ label: 'Advanced' });
    });

    // --- Coverage for uncovered lines 158-159 (html_block) ---
    it('converts html_block row', () => {
      const result = rowToSectionContent({
        type: 'html_block', label: 'Custom HTML', content: '<div>Hello</div>',
      });
      expect(result.htmlContent).toBe('<div>Hello</div>');
    });

    it('converts html_block row with empty content', () => {
      const result = rowToSectionContent({
        type: 'html_block', label: 'Custom HTML',
      });
      expect(result.htmlContent).toBe('');
    });

    // --- Coverage for uncovered lines 164-165 (script) ---
    it('converts script row', () => {
      const result = rowToSectionContent({
        type: 'script', label: 'Script', content: 'console.log("hello")',
      });
      expect(result.scriptContent).toBe('console.log("hello")');
    });

    it('converts script row with empty content', () => {
      const result = rowToSectionContent({
        type: 'script', label: 'Script',
      });
      expect(result.scriptContent).toBe('');
    });

    // --- Coverage for uncovered lines 169-170 (ticket_tailor) ---
    it('converts ticket_tailor row', () => {
      const result = rowToSectionContent({
        type: 'ticket_tailor', label: 'Tickets', content: '[tt-event id="xxx" organizer="yyy"]',
      });
      expect(result.ticketTailorShortcode).toBe('[tt-event id="xxx" organizer="yyy"]');
    });

    it('converts ticket_tailor row with empty content', () => {
      const result = rowToSectionContent({
        type: 'ticket_tailor', label: 'Tickets',
      });
      expect(result.ticketTailorShortcode).toBe('');
    });

    // --- Coverage for uncovered lines 184-185 (shortcode) ---
    it('converts shortcode row', () => {
      const result = rowToSectionContent({
        type: 'shortcode', label: 'Embed', content: '<iframe src="https://example.com"></iframe>',
      });
      expect(result.shortcodeContent).toBe('<iframe src="https://example.com"></iframe>');
    });

    it('converts shortcode row with empty content', () => {
      const result = rowToSectionContent({
        type: 'shortcode', label: 'Embed',
      });
      expect(result.shortcodeContent).toBe('');
    });

    // --- Branch coverage: fallback default values and edge cases ---

    it('about with undefined content defaults to empty string', () => {
      const result = rowToSectionContent({ type: 'about', label: 'About' });
      expect(result.text).toBe('');
    });

    it('highlights with empty content produces empty array', () => {
      const result = rowToSectionContent({ type: 'highlights', label: 'Features', content: '' });
      expect(result.highlights).toEqual([]);
    });

    it('highlights with undefined content produces empty array', () => {
      const result = rowToSectionContent({ type: 'highlights', label: 'Features' });
      expect(result.highlights).toEqual([]);
    });

    it('location with all missing extras defaults to empty strings', () => {
      const result = rowToSectionContent({ type: 'location', label: 'Venue' });
      expect(result.venueName).toBe('');
      expect(result.address).toBe('');
      expect(result.city).toBe('');
      expect(result.country).toBe('');
    });

    it('info with content but no extra1 produces empty items', () => {
      const result = rowToSectionContent({
        type: 'info', label: 'FAQ', content: 'Question 1',
      });
      expect(result.items).toEqual([]);
    });

    it('info with extra2 but no extra3 only includes first item', () => {
      const result = rowToSectionContent({
        type: 'info', label: 'FAQ', content: 'Q1', extra1: 'A1', extra2: 'Q2',
      });
      expect(result.items).toHaveLength(1);
      expect(result.items![0].title).toBe('Q1');
      expect(result.items![0].content).toBe('A1');
    });

    it('info with no content at all produces empty items', () => {
      const result = rowToSectionContent({ type: 'info', label: 'FAQ' });
      expect(result.items).toEqual([]);
    });

    it('testimonials with all missing fields uses defaults', () => {
      const result = rowToSectionContent({ type: 'testimonials', label: 'Reviews' });
      expect(result.testimonials).toHaveLength(1);
      expect(result.testimonials![0].quote).toBe('');
      expect(result.testimonials![0].author).toBe('');
      expect(result.testimonials![0].photo).toBe('');
      expect(result.testimonials![0].rating).toBe(5);
    });

    it('testimonials with invalid rating defaults to 5', () => {
      const result = rowToSectionContent({
        type: 'testimonials', label: 'Reviews', content: 'Nice!',
        extra1: 'John', extra2: 'pic.jpg', extra3: 'abc',
      });
      expect(result.testimonials![0].rating).toBe(5);
    });

    it('pricing with all empty/default fields uses defaults', () => {
      const result = rowToSectionContent({ type: 'pricing', label: 'Pricing' });
      expect(result.tiers).toHaveLength(1);
      expect(result.tiers![0].name).toBe('Basic');
      expect(result.tiers![0].price).toBe('$0');
      expect(result.tiers![0].features).toEqual([]);
      expect(result.tiers![0].ctaLabel).toBe('Get Started');
    });

    it('links with missing fields uses defaults', () => {
      const result = rowToSectionContent({ type: 'links', label: 'Links' });
      expect(result.links).toHaveLength(1);
      expect(result.links![0].label).toBe('Link');
      expect(result.links![0].target).toBe('');
      expect(result.links![0].type).toBe('url');
    });

    it('gallery with empty content produces empty images array', () => {
      const result = rowToSectionContent({ type: 'gallery', label: 'Gallery', content: '' });
      expect(result.images).toEqual([]);
    });

    it('gallery with undefined content produces empty images array', () => {
      const result = rowToSectionContent({ type: 'gallery', label: 'Gallery' });
      expect(result.images).toEqual([]);
    });

    it('button with scroll type sets buttonType to scroll', () => {
      const result = rowToSectionContent({
        type: 'button', label: 'CTA', content: 'Go Down', extra2: 'scroll',
      });
      expect(result.buttonType).toBe('scroll');
    });

    it('button with unknown type defaults to url', () => {
      const result = rowToSectionContent({
        type: 'button', label: 'CTA', content: 'Click', extra2: 'randomtype',
      });
      expect(result.buttonType).toBe('url');
    });

    it('button with all missing fields uses defaults', () => {
      const result = rowToSectionContent({ type: 'button', label: 'CTA' });
      expect(result.buttonLabel).toBe('Click Here');
      expect(result.buttonTarget).toBe('');
      expect(result.buttonType).toBe('url');
      expect(result.buttonStyle).toBe('primary');
      expect(result.buttonAlignment).toBe('center');
    });

    it('button with no extra2 defaults buttonType to url', () => {
      const result = rowToSectionContent({
        type: 'button', label: 'CTA', content: 'Press Me', extra1: 'https://example.com',
      });
      expect(result.buttonType).toBe('url');
    });

    it('details with empty content produces empty danceStyles array', () => {
      const result = rowToSectionContent({ type: 'details', label: 'Details', content: '' });
      expect(result.danceStyles).toEqual([]);
    });

    it('details with undefined content produces empty danceStyles array', () => {
      const result = rowToSectionContent({ type: 'details', label: 'Details' });
      expect(result.danceStyles).toEqual([]);
    });

    it('video with upload type sets videoType to upload', () => {
      const result = rowToSectionContent({
        type: 'video', label: 'Video', content: 'video.mp4', extra1: 'upload',
      });
      expect(result.videoType).toBe('upload');
    });

    it('video with no extras uses defaults', () => {
      const result = rowToSectionContent({ type: 'video', label: 'Video' });
      expect(result.videoUrl).toBe('');
      expect(result.videoType).toBe('youtube');
      expect(result.caption).toBe('');
    });

    it('image with no extras uses defaults', () => {
      const result = rowToSectionContent({ type: 'image', label: 'Photo' });
      expect(result.image).toBe('');
      expect(result.altText).toBe('');
      expect(result.caption).toBe('');
    });

    it('downloads with all missing fields uses defaults', () => {
      const result = rowToSectionContent({ type: 'downloads', label: 'Files' });
      expect(result.files).toHaveLength(1);
      expect(result.files![0].url).toBe('');
      expect(result.files![0].name).toBe('Download');
      expect(result.files![0].fileName).toBe('file');
      expect(result.files![0].description).toBe('');
    });

    it('form with all missing fields uses defaults', () => {
      const result = rowToSectionContent({ type: 'form', label: 'Contact' });
      expect(result.formTitle).toBe('Contact Us');
      expect(result.formDescription).toBe('');
      expect(result.submitLabel).toBe('Send Message');
      expect(result.notificationEmail).toBe('');
      expect(result.successMessage).toBe('Thank you! Your message has been sent.');
      expect(result.fields).toHaveLength(3);
    });

    it('countdown with invalid style defaults to cards', () => {
      const result = rowToSectionContent({
        type: 'countdown', label: 'Timer', content: '2025-12-31',
        extra1: '12:00', extra2: 'Expired!', extra3: 'invalid_style',
      });
      expect(result.countdownStyle).toBe('cards');
    });

    it('countdown with all missing fields uses defaults', () => {
      const result = rowToSectionContent({ type: 'countdown', label: 'Timer' });
      expect(result.countdownTargetDate).toBe('');
      expect(result.countdownTargetTime).toBe('00:00');
      expect(result.countdownExpiredText).toBe('Event Started!');
      expect(result.countdownStyle).toBe('cards');
      expect(result.countdownAlignment).toBe('center');
    });
  });
});
