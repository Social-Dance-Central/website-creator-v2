import { describe, it, expect } from 'vitest';
import {
  SECTION_TYPES,
  getSectionIcon,
  getSectionLabel,
  getLayoutIcon,
} from '../sectionTypes';
import { FileText, Square, Columns, LayoutGrid } from 'lucide-react';

describe('SECTION_TYPES', () => {
  it('has categories: content, media, venue, commerce, embed', () => {
    expect(Object.keys(SECTION_TYPES)).toEqual(
      expect.arrayContaining(['content', 'media', 'venue', 'commerce', 'embed'])
    );
  });

  it('each type has value, label, icon, and description', () => {
    for (const category of Object.values(SECTION_TYPES)) {
      for (const type of category) {
        expect(type.value).toBeDefined();
        expect(type.label).toBeDefined();
        expect(type.icon).toBeDefined();
        expect(type.description).toBeDefined();
      }
    }
  });
});

describe('getSectionIcon', () => {
  it('returns correct icon for known type', () => {
    const icon = getSectionIcon('about');
    expect(icon).toBe(FileText);
  });

  it('returns FileText fallback for unknown type', () => {
    const icon = getSectionIcon('nonexistent_type');
    expect(icon).toBe(FileText);
  });

  it('returns correct icon for types in different categories', () => {
    // Media category
    const galleryIcon = getSectionIcon('gallery');
    expect(galleryIcon).toBeDefined();
    expect(galleryIcon).not.toBe(FileText);

    // Commerce category
    const pricingIcon = getSectionIcon('pricing');
    expect(pricingIcon).toBeDefined();
    expect(pricingIcon).not.toBe(FileText);
  });
});

describe('getSectionLabel', () => {
  it('returns correct label for known type', () => {
    expect(getSectionLabel('about')).toBe('About');
    expect(getSectionLabel('gallery')).toBe('Gallery');
    expect(getSectionLabel('pricing')).toBe('Pricing');
  });

  it('returns the type string itself for unknown type', () => {
    expect(getSectionLabel('unknown_type')).toBe('unknown_type');
  });
});

describe('getLayoutIcon', () => {
  it('returns Square for card layout', () => {
    expect(getLayoutIcon('card')).toBe(Square);
  });

  it('returns Columns for card-half layout', () => {
    expect(getLayoutIcon('card-half')).toBe(Columns);
  });

  it('returns LayoutGrid for full-width layout', () => {
    expect(getLayoutIcon('full-width')).toBe(LayoutGrid);
  });

  it('returns Square for unknown layout', () => {
    expect(getLayoutIcon('unknown_layout')).toBe(Square);
  });
});
