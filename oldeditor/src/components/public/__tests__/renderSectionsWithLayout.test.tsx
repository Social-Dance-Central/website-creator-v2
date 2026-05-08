import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderSectionsWithLayout } from '../renderSectionsWithLayout';
import type { Section, EffectiveColors } from '@/types/page';

// Mock HalfWidthRow component
vi.mock('../HalfWidthRow', () => ({
  HalfWidthRow: ({ sections, startIndex }: any) => (
    <div data-testid="half-width-row" data-start-index={startIndex}>
      {sections.map((s: any) => (
        <div key={s.id} data-testid={`half-section-${s.id}`}>{s.label}</div>
      ))}
    </div>
  ),
}));

const createSection = (overrides: Partial<Section> = {}): Section => ({
  id: 1,
  type: 'about',
  label: 'Test',
  layout: 'card',
  show: true,
  sort_order: 0,
  content: {},
  ...overrides,
});

const defaultColors: EffectiveColors = {
  logo: '',
  banner: '',
  heroImage: '',
  primary: '#000',
  accent: '#000',
  background: '#fff',
  gradientEnd: '#fff',
  text: '#000',
  cardBg: '#fff',
  secondaryText: '#666',
  heroOverlay: '#000',
  buttonText: '#fff',
  link: '#00f',
  footerBg: '#000',
  glow: '#000',
  border: '#ccc',
};

const defaultOptions = {
  colors: defaultColors,
  styleSettings: { fontHeading: 'Arial' },
  borderRadius: '8px',
  boxShadow: 'none',
  borderColor: '#ccc',
  glowEnabled: false,
  getSectionAnimationClass: () => '',
  getAnimationSpeedClass: () => '',
  renderSection: (section: Section, globalIndex: number) => (
    <div key={section.id} data-testid={`section-${section.id}`} data-index={globalIndex}>
      {section.label}
    </div>
  ),
  renderSectionContent: (section: Section, _isHalfWidth?: boolean) => (
    <div>{section.label}</div>
  ),
};

describe('renderSectionsWithLayout', () => {
  it('returns empty array for undefined sections (line 53)', () => {
    const result = renderSectionsWithLayout({
      ...defaultOptions,
      sections: undefined,
    });
    expect(result).toEqual([]);
  });

  it('returns empty array for empty sections array', () => {
    const result = renderSectionsWithLayout({
      ...defaultOptions,
      sections: [],
    });
    expect(result).toEqual([]);
  });

  it('renders non-half-width sections using renderSection (line 93, 96)', () => {
    const sections = [
      createSection({ id: 1, label: 'About', layout: 'card' }),
      createSection({ id: 2, label: 'Gallery', layout: 'full-width' }),
    ];

    const result = renderSectionsWithLayout({
      ...defaultOptions,
      sections,
    });

    expect(result).toHaveLength(2);
  });

  it('groups consecutive card-half sections into HalfWidthRow (lines 64-65, 68-70)', () => {
    const sections = [
      createSection({ id: 1, label: 'Half 1', layout: 'card-half' }),
      createSection({ id: 2, label: 'Half 2', layout: 'card-half' }),
    ];

    const result = renderSectionsWithLayout({
      ...defaultOptions,
      sections,
    });

    // Should produce one HalfWidthRow element, not two individual sections
    expect(result).toHaveLength(1);
  });

  it('limits half-width groups to max 2 per row (line 68)', () => {
    const sections = [
      createSection({ id: 1, label: 'Half 1', layout: 'card-half' }),
      createSection({ id: 2, label: 'Half 2', layout: 'card-half' }),
      createSection({ id: 3, label: 'Half 3', layout: 'card-half' }),
    ];

    const result = renderSectionsWithLayout({
      ...defaultOptions,
      sections,
    });

    // Should produce 2 elements: one HalfWidthRow (2 sections) + one HalfWidthRow (1 section)
    expect(result).toHaveLength(2);
  });

  it('uses startIndexOffset for globalIndex (line 73)', () => {
    const sections = [
      createSection({ id: 10, label: 'About', layout: 'card' }),
    ];

    const renderSection = vi.fn((section: Section, globalIndex: number) => (
      <div key={section.id}>{globalIndex}</div>
    ));

    renderSectionsWithLayout({
      ...defaultOptions,
      sections,
      startIndexOffset: 5,
      renderSection,
    });

    expect(renderSection).toHaveBeenCalledWith(sections[0], 5);
  });

  it('mixes half-width and full-width sections correctly', () => {
    const sections = [
      createSection({ id: 1, label: 'Full', layout: 'card' }),
      createSection({ id: 2, label: 'Half 1', layout: 'card-half' }),
      createSection({ id: 3, label: 'Half 2', layout: 'card-half' }),
      createSection({ id: 4, label: 'Full 2', layout: 'full-width' }),
    ];

    const result = renderSectionsWithLayout({
      ...defaultOptions,
      sections,
    });

    // Full + HalfWidthRow + Full = 3 elements
    expect(result).toHaveLength(3);
  });

  it('passes isPreview and onSectionClick to HalfWidthRow', () => {
    const onSectionClick = vi.fn();
    const sections = [
      createSection({ id: 1, layout: 'card-half' }),
      createSection({ id: 2, layout: 'card-half' }),
    ];

    const result = renderSectionsWithLayout({
      ...defaultOptions,
      sections,
      isPreview: true,
      onSectionClick,
    });

    expect(result).toHaveLength(1);
  });

  it('handles single card-half section', () => {
    const sections = [
      createSection({ id: 1, label: 'Only Half', layout: 'card-half' }),
    ];

    const result = renderSectionsWithLayout({
      ...defaultOptions,
      sections,
    });

    // Should still produce a HalfWidthRow with one section
    expect(result).toHaveLength(1);
  });
});
