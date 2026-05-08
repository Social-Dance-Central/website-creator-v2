import { describe, it, expect, vi, beforeEach } from 'vitest';
import { exportSectionsToCSV, downloadSectionsAsCSV } from '../csvSectionExporter';
import type { Section } from '@/types/page';

// Expose internal functions for testing by re-importing via the module
// Since escapeCSVValue and sectionToCSVRow are not exported, we test them
// indirectly through exportSectionsToCSV.

const makeSection = (type: string, label: string, content: any, layout = 'card'): Section => ({
  id: Math.random(),
  type,
  label,
  layout: layout as any,
  content,
  show: true,
  sort_order: 0,
});

describe('escapeCSVValue (tested indirectly via exportSectionsToCSV)', () => {
  it('returns empty string for null/undefined content fields', () => {
    const sections = [makeSection('about', 'Test', { text: undefined })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    // The content column (col1) should be empty since text is undefined
    const cols = lines[1].split(',');
    // type=about, label=Test, layout=card, content="", extra1="", extra2="", extra3=""
    expect(cols[0]).toBe('about');
    expect(cols[1]).toBe('Test');
    expect(cols[3]).toBe('');
  });

  it('returns plain string without special chars', () => {
    const sections = [makeSection('about', 'About Us', { text: 'Simple text' })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('Simple text');
    // No quotes wrapping since no special chars
    expect(lines[1]).not.toContain('"Simple text"');
  });

  it('wraps strings with commas in quotes', () => {
    const sections = [makeSection('about', 'Hello, World', { text: 'one, two, three' })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('"Hello, World"');
    expect(lines[1]).toContain('"one, two, three"');
  });

  it('escapes double quotes by doubling them', () => {
    const sections = [makeSection('about', 'Say "Hello"', { text: 'test' })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('"Say ""Hello"""');
  });
});

describe('sectionToCSVRow (tested indirectly via exportSectionsToCSV)', () => {
  it('converts about section with HTML stripping', () => {
    const sections = [makeSection('about', 'About Us', { text: '<p>Hello <strong>world</strong></p>' })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('about');
    expect(lines[1]).toContain('About Us');
    expect(lines[1]).toContain('Hello world');
    expect(lines[1]).not.toContain('<p>');
    expect(lines[1]).not.toContain('<strong>');
  });

  it('converts gallery section with images as comma-separated URLs', () => {
    const sections = [makeSection('gallery', 'Photos', {
      images: [
        { url: 'https://example.com/a.jpg', altText: 'Image A' },
        { url: 'https://example.com/b.jpg', altText: 'Image B' },
      ],
    })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('https://example.com/a.jpg');
    expect(lines[1]).toContain('https://example.com/b.jpg');
  });

  it('converts gallery section with legacy string image URLs', () => {
    const sections = [makeSection('gallery', 'Photos', {
      images: ['https://example.com/a.jpg', 'https://example.com/b.jpg'],
    })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('https://example.com/a.jpg');
    expect(lines[1]).toContain('https://example.com/b.jpg');
  });

  it('converts pricing section with first tier data', () => {
    const sections = [makeSection('pricing', 'Plans', {
      tiers: [
        { name: 'Basic', price: '$10/mo', features: ['Feature A', 'Feature B'], ctaLabel: 'Sign Up' },
        { name: 'Pro', price: '$20/mo', features: ['All'], ctaLabel: 'Go Pro' },
      ],
    })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('Basic');
    expect(lines[1]).toContain('$10/mo');
    expect(lines[1]).toContain('Sign Up');
    // Only first tier is exported
    expect(lines[1]).not.toContain('Pro');
  });

  it('converts form section with title, description, submit label, email', () => {
    const sections = [makeSection('form', 'Contact', {
      formTitle: 'Contact Us',
      formDescription: 'Send a message',
      submitLabel: 'Send',
      notificationEmail: 'info@test.com',
    })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('Contact Us');
    expect(lines[1]).toContain('Send a message');
    expect(lines[1]).toContain('Send');
    expect(lines[1]).toContain('info@test.com');
  });

  it('converts location section with venue, address, city, country', () => {
    const sections = [makeSection('location', 'Venue', {
      venueName: 'Dance Hall',
      address: '123 Main St',
      city: 'NYC',
      country: 'USA',
    })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('Dance Hall');
    expect(lines[1]).toContain('123 Main St');
    expect(lines[1]).toContain('NYC');
    expect(lines[1]).toContain('USA');
  });

  it('converts unknown type gracefully by serializing as JSON', () => {
    const sections = [makeSection('unknown_type', 'Mystery', { foo: 'bar', baz: 42 })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('unknown_type');
    expect(lines[1]).toContain('Mystery');
    // Content should be JSON-serialized
    expect(lines[1]).toContain('foo');
    expect(lines[1]).toContain('bar');
  });

  it('converts testimonials section with first testimonial data', () => {
    const sections = [makeSection('testimonials', 'Reviews', {
      testimonials: [{ quote: 'Great service!', author: 'Jane', photo: 'photo.jpg', rating: 5 }],
    })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('Great service!');
    expect(lines[1]).toContain('Jane');
    expect(lines[1]).toContain('photo.jpg');
    expect(lines[1]).toContain('5');
  });

  it('converts info section with first Q&A pair', () => {
    const sections = [makeSection('info', 'FAQ', {
      items: [
        { title: 'Question 1', content: 'Answer 1' },
        { title: 'Question 2', content: 'Answer 2' },
      ],
    })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('Question 1');
    expect(lines[1]).toContain('Answer 1');
    expect(lines[1]).toContain('Question 2');
    expect(lines[1]).toContain('Answer 2');
  });

  it('converts links section with first link data', () => {
    const sections = [makeSection('links', 'Links', {
      links: [{ label: 'My Site', target: 'https://example.com', type: 'url' }],
    })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('My Site');
    expect(lines[1]).toContain('https://example.com');
    expect(lines[1]).toContain('url');
  });

  it('converts button section with all fields', () => {
    const sections = [makeSection('button', 'CTA', {
      buttonLabel: 'Click Me',
      buttonTarget: 'https://example.com',
      buttonType: 'url',
      buttonStyle: 'primary',
    })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('Click Me');
    expect(lines[1]).toContain('https://example.com');
    expect(lines[1]).toContain('url');
    expect(lines[1]).toContain('primary');
  });

  it('converts video section', () => {
    const sections = [makeSection('video', 'My Video', {
      videoUrl: 'https://youtube.com/watch?v=abc',
      videoType: 'youtube',
      caption: 'A great video',
    })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('youtube.com');
    expect(lines[1]).toContain('youtube');
    expect(lines[1]).toContain('A great video');
  });

  it('converts image section', () => {
    const sections = [makeSection('image', 'Banner', {
      image: 'https://example.com/img.jpg',
      altText: 'Banner image',
      caption: 'Our banner',
    })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('https://example.com/img.jpg');
    expect(lines[1]).toContain('Banner image');
    expect(lines[1]).toContain('Our banner');
  });

  it('converts downloads section with first file data', () => {
    const sections = [makeSection('downloads', 'Files', {
      files: [{
        url: 'https://example.com/file.pdf',
        name: 'My PDF',
        fileName: 'file.pdf',
        description: 'A document',
      }],
    })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('https://example.com/file.pdf');
    expect(lines[1]).toContain('My PDF');
    expect(lines[1]).toContain('file.pdf');
    expect(lines[1]).toContain('A document');
  });

  it('converts details section with dance styles, instructors, djs, dress code', () => {
    const sections = [makeSection('details', 'Event Details', {
      danceStyles: ['Salsa', 'Bachata'],
      instructors: ['John', 'Jane'],
      djs: ['DJ Mix'],
      dressCode: 'Smart casual',
    })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('details');
    expect(lines[1]).toContain('Smart casual');
  });

  it('converts html_block section', () => {
    const sections = [makeSection('html_block', 'Custom HTML', {
      title: 'Widget',
      htmlContent: '<div>Hello</div>',
    })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('Widget');
    expect(lines[1]).toContain('<div>Hello</div>');
  });

  it('converts script section', () => {
    const sections = [makeSection('script', 'Tracking', {
      scriptContent: 'console.log("hi")',
    })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('script');
  });

  it('converts attributes section with joined labels', () => {
    const sections = [makeSection('attributes', 'Badges', {
      attributes: [{ label: 'Live DJ' }, { label: 'Free Drinks' }],
    })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('attributes');
    expect(lines[1]).toContain('Live DJ');
    expect(lines[1]).toContain('Free Drinks');
  });

  it('converts highlights section with joined text', () => {
    const sections = [makeSection('highlights', 'Features', {
      highlights: ['Live DJ', 'Free Drinks', 'Parking'],
    })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('highlights');
    expect(lines[1]).toContain('Features');
    expect(lines[1]).toContain('Live DJ');
    expect(lines[1]).toContain('Free Drinks');
    expect(lines[1]).toContain('Parking');
  });

  it('converts highlights section with empty array', () => {
    const sections = [makeSection('highlights', 'No Highlights', {
      highlights: [],
    })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('highlights');
    expect(lines[1]).toContain('No Highlights');
  });

  it('converts ticket_tailor section', () => {
    const sections = [makeSection('ticket_tailor', 'Tickets', {
      ticketTailorShortcode: '[tt-event id="123"]',
    })];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('ticket_tailor');
  });

  it('handles section with empty content object gracefully', () => {
    const sections = [makeSection('about', 'Empty', {})];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('about');
    expect(lines[1]).toContain('Empty');
  });
});

describe('exportSectionsToCSV', () => {
  it('includes header row as first line', () => {
    const csv = exportSectionsToCSV([]);
    expect(csv).toBe('type,label,layout,content,extra1,extra2,extra3');
  });

  it('includes all section rows after header', () => {
    const sections = [
      makeSection('about', 'About', { text: 'Hello' }),
      makeSection('button', 'CTA', { buttonLabel: 'Go' }),
      makeSection('video', 'Vid', { videoUrl: 'https://v.com' }),
    ];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    // 1 header + 3 data rows
    expect(lines.length).toBe(4);
    expect(lines[0]).toBe('type,label,layout,content,extra1,extra2,extra3');
    expect(lines[1]).toContain('about');
    expect(lines[2]).toContain('button');
    expect(lines[3]).toContain('video');
  });

  it('escapes values containing newlines', () => {
    const sections = [makeSection('about', 'Multi\nLine', { text: 'test' })];
    const csv = exportSectionsToCSV(sections);
    expect(csv).toContain('"Multi\nLine"');
  });

  it('uses correct layout column value', () => {
    const sections = [makeSection('about', 'Full', { text: 'text' }, 'full-width')];
    const csv = exportSectionsToCSV(sections);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('full-width');
  });
});

describe('uncovered branch fallbacks', () => {
  it('handles section with label: undefined (falls back to empty string)', () => {
    const section = makeSection('about', undefined as any, { text: 'Hello' });
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    // label column should be empty
    expect(cols[1]).toBe('');
  });

  it('handles section with layout: undefined (falls back to "card")', () => {
    const section: Section = {
      id: 1,
      type: 'about',
      label: 'Test',
      layout: undefined as any,
      content: { text: 'Hello' },
      show: true,
      sort_order: 0,
    };
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    // layout column should default to "card"
    expect(cols[2]).toBe('card');
  });

  it('handles section with content: null (falls back to empty object)', () => {
    const section = makeSection('about', 'Test', null);
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    // col1 (content) should be empty since content is null and text is undefined
    expect(cols[3]).toBe('');
  });

  it('handles info section with only 1 item (skips second item block)', () => {
    const section = makeSection('info', 'FAQ', {
      items: [{ title: 'Only Question', content: 'Only Answer' }],
    });
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('Only Question');
    expect(lines[1]).toContain('Only Answer');
    // col3 and col4 should be empty since there's no second item
    const cols = lines[1].split(',');
    expect(cols[5]).toBe('');
    expect(cols[6]).toBe('');
  });

  it('handles info section with empty items array', () => {
    const section = makeSection('info', 'FAQ', { items: [] });
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    // All content columns should be empty
    expect(cols[3]).toBe('');
    expect(cols[4]).toBe('');
    expect(cols[5]).toBe('');
    expect(cols[6]).toBe('');
  });

  it('handles testimonials section with empty array', () => {
    const section = makeSection('testimonials', 'Reviews', { testimonials: [] });
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    // All content columns should be empty
    expect(cols[3]).toBe('');
    expect(cols[4]).toBe('');
    expect(cols[5]).toBe('');
    expect(cols[6]).toBe('');
  });

  it('handles pricing section with empty tiers array', () => {
    const section = makeSection('pricing', 'Plans', { tiers: [] });
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    expect(cols[3]).toBe('');
    expect(cols[4]).toBe('');
    expect(cols[5]).toBe('');
    expect(cols[6]).toBe('');
  });

  it('handles links section with empty links array', () => {
    const section = makeSection('links', 'Links', { links: [] });
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    expect(cols[3]).toBe('');
    expect(cols[4]).toBe('');
    expect(cols[5]).toBe('');
  });

  it('handles downloads section with empty files array', () => {
    const section = makeSection('downloads', 'Files', { files: [] });
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    expect(cols[3]).toBe('');
    expect(cols[4]).toBe('');
    expect(cols[5]).toBe('');
    expect(cols[6]).toBe('');
  });

  it('handles gallery section with empty images array', () => {
    const section = makeSection('gallery', 'Photos', { images: [] });
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    // col1 should be empty since no images
    expect(cols[3]).toBe('');
  });

  it('handles testimonial with missing rating (falls back to empty string)', () => {
    const section = makeSection('testimonials', 'Reviews', {
      testimonials: [{ quote: 'Nice!', author: 'Bob', photo: 'pic.jpg' }],
    });
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('Nice!');
    expect(lines[1]).toContain('Bob');
    expect(lines[1]).toContain('pic.jpg');
    // rating column (col4 / extra3) should be empty
    const cols = lines[1].split(',');
    expect(cols[6]).toBe('');
  });

  it('handles link with missing type (falls back to "url")', () => {
    const section = makeSection('links', 'Links', {
      links: [{ label: 'My Link', target: 'https://example.com' }],
    });
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    expect(lines[1]).toContain('My Link');
    expect(lines[1]).toContain('https://example.com');
    // type should default to "url"
    const cols = lines[1].split(',');
    expect(cols[5]).toBe('url');
  });

  it('handles button section with all fields undefined', () => {
    const section = makeSection('button', 'CTA', {});
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    // buttonLabel falls back to ""
    expect(cols[3]).toBe('');
    // buttonTarget falls back to ""
    expect(cols[4]).toBe('');
    // buttonType falls back to "url"
    expect(cols[5]).toBe('url');
    // buttonStyle falls back to "primary"
    expect(cols[6]).toBe('primary');
  });

  it('handles video section with all fields undefined', () => {
    const section = makeSection('video', 'My Video', {});
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    // videoUrl falls back to ""
    expect(cols[3]).toBe('');
    // videoType falls back to ""
    expect(cols[4]).toBe('');
    // caption falls back to ""
    expect(cols[5]).toBe('');
  });

  it('handles image section with all fields undefined', () => {
    const section = makeSection('image', 'Banner', {});
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    // image falls back to ""
    expect(cols[3]).toBe('');
    // altText falls back to ""
    expect(cols[4]).toBe('');
    // caption falls back to ""
    expect(cols[5]).toBe('');
  });

  it('handles downloads section with file having all fields undefined', () => {
    const section = makeSection('downloads', 'Files', {
      files: [{}],
    });
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    // url falls back to ""
    expect(cols[3]).toBe('');
    // name falls back to ""
    expect(cols[4]).toBe('');
    // fileName falls back to ""
    expect(cols[5]).toBe('');
    // description falls back to ""
    expect(cols[6]).toBe('');
  });

  it('handles details section with all undefined arrays', () => {
    const section = makeSection('details', 'Event Details', {});
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    // danceStyles falls back to [] -> joined as ""
    expect(cols[3]).toBe('');
    // instructors falls back to [] -> joined as ""
    expect(cols[4]).toBe('');
    // djs falls back to [] -> joined as ""
    expect(cols[5]).toBe('');
    // dressCode falls back to ""
    expect(cols[6]).toBe('');
  });

  it('handles location section with all undefined fields', () => {
    const section = makeSection('location', 'Venue', {});
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    // venueName falls back to ""
    expect(cols[3]).toBe('');
    // address falls back to ""
    expect(cols[4]).toBe('');
    // city falls back to ""
    expect(cols[5]).toBe('');
    // country falls back to ""
    expect(cols[6]).toBe('');
  });

  it('handles highlights section with undefined highlights (falls back to [])', () => {
    const section = makeSection('highlights', 'Features', {});
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    expect(cols[3]).toBe('');
  });

  it('handles info section with undefined items (falls back to [])', () => {
    const section = makeSection('info', 'FAQ', {});
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    expect(cols[3]).toBe('');
    expect(cols[4]).toBe('');
    expect(cols[5]).toBe('');
    expect(cols[6]).toBe('');
  });

  it('handles info section item with undefined title and content (falls back to "")', () => {
    const section = makeSection('info', 'FAQ', {
      items: [{ title: undefined, content: undefined }, { title: undefined, content: undefined }],
    });
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    expect(cols[3]).toBe('');
    expect(cols[4]).toBe('');
    expect(cols[5]).toBe('');
    expect(cols[6]).toBe('');
  });

  it('handles testimonials section with undefined testimonials (falls back to [])', () => {
    const section = makeSection('testimonials', 'Reviews', {});
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    expect(cols[3]).toBe('');
    expect(cols[4]).toBe('');
    expect(cols[5]).toBe('');
    expect(cols[6]).toBe('');
  });

  it('handles testimonials section with undefined quote, author, photo fields (falls back to "")', () => {
    const section = makeSection('testimonials', 'Reviews', {
      testimonials: [{ quote: undefined, author: undefined, photo: undefined, rating: undefined }],
    });
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    expect(cols[3]).toBe('');
    expect(cols[4]).toBe('');
    expect(cols[5]).toBe('');
    expect(cols[6]).toBe('');
  });

  it('handles pricing section with undefined tiers (falls back to [])', () => {
    const section = makeSection('pricing', 'Plans', {});
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    expect(cols[3]).toBe('');
    expect(cols[4]).toBe('');
    expect(cols[5]).toBe('');
    expect(cols[6]).toBe('');
  });

  it('handles pricing section with tier having undefined fields (falls back to "")', () => {
    const section = makeSection('pricing', 'Plans', {
      tiers: [{ name: undefined, price: undefined, features: undefined, ctaLabel: undefined }],
    });
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    expect(cols[3]).toBe('');
    expect(cols[4]).toBe('');
    // features || [] -> [].join(",") -> ""
    expect(cols[5]).toBe('');
    expect(cols[6]).toBe('');
  });

  it('handles links section with undefined links (falls back to [])', () => {
    const section = makeSection('links', 'Links', {});
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    expect(cols[3]).toBe('');
    expect(cols[4]).toBe('');
    expect(cols[5]).toBe('');
  });

  it('handles links section with link having undefined label and target (falls back to "")', () => {
    const section = makeSection('links', 'Links', {
      links: [{ label: undefined, target: undefined, type: undefined }],
    });
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    expect(cols[3]).toBe('');
    expect(cols[4]).toBe('');
    // type falls back to "url"
    expect(cols[5]).toBe('url');
  });

  it('handles gallery section with undefined images (falls back to [])', () => {
    const section = makeSection('gallery', 'Photos', {});
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    expect(cols[3]).toBe('');
  });

  it('handles downloads section with undefined files (falls back to [])', () => {
    const section = makeSection('downloads', 'Files', {});
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    expect(cols[3]).toBe('');
    expect(cols[4]).toBe('');
    expect(cols[5]).toBe('');
    expect(cols[6]).toBe('');
  });

  it('handles attributes section with undefined attributes (falls back to [])', () => {
    const section = makeSection('attributes', 'Badges', {});
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    expect(cols[3]).toBe('');
  });

  it('handles html_block section with all undefined fields (falls back to "")', () => {
    const section = makeSection('html_block', 'Custom HTML', {});
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    expect(cols[3]).toBe('');
    expect(cols[4]).toBe('');
  });

  it('handles script section with undefined scriptContent (falls back to "")', () => {
    const section = makeSection('script', 'Tracking', {});
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    expect(cols[3]).toBe('');
  });

  it('handles form section with all undefined fields (falls back to "")', () => {
    const section = makeSection('form', 'Contact', {});
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    expect(cols[3]).toBe('');
    expect(cols[4]).toBe('');
    expect(cols[5]).toBe('');
    expect(cols[6]).toBe('');
  });

  it('handles ticket_tailor section with undefined shortcode (falls back to "")', () => {
    const section = makeSection('ticket_tailor', 'Tickets', {});
    const csv = exportSectionsToCSV([section]);
    const lines = csv.split('\n');
    const cols = lines[1].split(',');
    expect(cols[3]).toBe('');
  });
});

describe('downloadSectionsAsCSV', () => {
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
      set href(v: string) { /* noop */ },
      set download(v: string) { /* noop */ },
      click: clickSpy,
    } as any);
  });

  it('triggers download with default filename', () => {
    const sections = [makeSection('about', 'About', { text: 'Hello' })];
    downloadSectionsAsCSV(sections);
    expect(createObjectURLSpy).toHaveBeenCalled();
    expect(clickSpy).toHaveBeenCalled();
    expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:mock-url');
  });
});
