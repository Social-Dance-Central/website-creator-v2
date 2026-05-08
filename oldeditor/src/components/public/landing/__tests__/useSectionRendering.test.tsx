import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useSectionRendering } from '../useSectionRendering';
import type { Page, Section, EffectiveColors } from '@/types/page';

// Mock dependencies
vi.mock('@/lib/public/sectionRenderer', () => ({
  renderSectionContent: vi.fn(() => null),
}));

vi.mock('../../sections/SectionWrapper', () => ({
  SectionWrapper: ({ children }: any) => children,
}));

vi.mock('../../HalfWidthRow', () => ({
  HalfWidthRow: ({ sections: _sections }: any) => null,
}));

const makeSection = (id: number, overrides: Partial<Section> = {}): Section => ({
  id,
  type: 'about',
  label: `Section ${id}`,
  show: true,
  sort_order: id,
  layout: 'card',
  content: { text: `Content ${id}` },
  ...overrides,
});

const defaultColors: EffectiveColors = {
  logo: '', banner: '', heroImage: '',
  primary: '#3B82F6', accent: '#3B82F6', background: '#FFFFFF',
  gradientEnd: '#000000', text: '#1E293B', cardBg: '#FFFFFF',
  secondaryText: '#64748B', heroOverlay: '#000000', buttonText: '#FFFFFF',
  link: '#3B82F6', footerBg: '#0F172A', glow: '#3B82F6', border: '#E2E8F0',
};

const defaultStyleSettings = {
  animationStyle: 'none',
  animationSpeed: 'normal',
  ctaAnimationType: 'none',
  sectionAnimationType: 'none',
  cardBorderRadius: 'md',
  cardShadowIntensity: 'medium',
  gradientDirection: 'to-b',
  buttonStyle: 'primary',
  fontHeading: 'Open Sans',
  fontBody: 'Open Sans',
};

const makePage = (overrides: Partial<Page> = {}): Page => ({
  id: 'page-1',
  owner_id: 'user-1',
  title: 'Test Page',
  sections: [
    makeSection(1),
    makeSection(2),
    makeSection(3),
  ],
  ...overrides,
});

const defaultProps = {
  colors: defaultColors,
  styleSettings: defaultStyleSettings,
  getBorderRadiusValue: () => '0.5rem',
  getShadowValue: () => 'none',
  getSectionAnimationClass: () => '',
  getAnimationSpeedClass: () => '',
};

describe('useSectionRendering', () => {
  describe('sortedSections', () => {
    it('returns sections sorted by sort_order', () => {
      const page = makePage({
        sections: [
          makeSection(1, { sort_order: 3 }),
          makeSection(2, { sort_order: 1 }),
          makeSection(3, { sort_order: 2 }),
        ],
      });
      const { result } = renderHook(() =>
        useSectionRendering({ page, ...defaultProps })
      );
      expect(result.current.sortedSections.map(s => s.id)).toEqual([2, 3, 1]);
    });

    it('filters out sections with show=false', () => {
      const page = makePage({
        sections: [
          makeSection(1, { show: true }),
          makeSection(2, { show: false }),
          makeSection(3, { show: true }),
        ],
      });
      const { result } = renderHook(() =>
        useSectionRendering({ page, ...defaultProps })
      );
      expect(result.current.sortedSections).toHaveLength(2);
      expect(result.current.sortedSections.map(s => s.id)).toEqual([1, 3]);
    });

    it('filters out page-mode sections', () => {
      const page = makePage({
        sections: [
          makeSection(1),
          makeSection(2, { navigation_mode: 'page' }),
          makeSection(3),
        ],
      });
      const { result } = renderHook(() =>
        useSectionRendering({ page, ...defaultProps })
      );
      expect(result.current.sortedSections).toHaveLength(2);
      expect(result.current.sortedSections.find(s => s.id === 2)).toBeUndefined();
    });

    it('includes hidden sections with main location', () => {
      const page = makePage({
        sections: [
          makeSection(1),
          makeSection(2, { navigation_mode: 'hidden', hidden_location: 'main' }),
        ],
      });
      const { result } = renderHook(() =>
        useSectionRendering({ page, ...defaultProps })
      );
      expect(result.current.sortedSections).toHaveLength(2);
    });

    it('includes hidden sections with no location (default to main)', () => {
      const page = makePage({
        sections: [
          makeSection(1),
          makeSection(2, { navigation_mode: 'hidden' }),
        ],
      });
      const { result } = renderHook(() =>
        useSectionRendering({ page, ...defaultProps })
      );
      expect(result.current.sortedSections).toHaveLength(2);
    });

    it('filters out hidden sections with parent location', () => {
      const page = makePage({
        sections: [
          makeSection(1),
          makeSection(2, { navigation_mode: 'hidden', hidden_location: 'parent' }),
        ],
      });
      const { result } = renderHook(() =>
        useSectionRendering({ page, ...defaultProps })
      );
      expect(result.current.sortedSections).toHaveLength(1);
    });

    it('handles empty sections array', () => {
      const page = makePage({ sections: [] });
      const { result } = renderHook(() =>
        useSectionRendering({ page, ...defaultProps })
      );
      expect(result.current.sortedSections).toEqual([]);
    });

    it('handles undefined sections', () => {
      const page = makePage({ sections: undefined });
      const { result } = renderHook(() =>
        useSectionRendering({ page, ...defaultProps })
      );
      expect(result.current.sortedSections).toEqual([]);
    });
  });

  describe('allVisibleSections', () => {
    it('returns all sections with show=true', () => {
      const page = makePage({
        sections: [
          makeSection(1, { show: true }),
          makeSection(2, { show: false }),
          makeSection(3, { show: true, navigation_mode: 'page' }),
        ],
      });
      const { result } = renderHook(() =>
        useSectionRendering({ page, ...defaultProps })
      );
      // allVisibleSections includes page-mode sections (only filters by show)
      expect(result.current.allVisibleSections).toHaveLength(2);
    });
  });

  describe('renderSections', () => {
    it('returns a function', () => {
      const page = makePage();
      const { result } = renderHook(() =>
        useSectionRendering({ page, ...defaultProps })
      );
      expect(typeof result.current.renderSections).toBe('function');
    });

    it('returns elements array', () => {
      const page = makePage({ sections: [makeSection(1), makeSection(2)] });
      const { result } = renderHook(() =>
        useSectionRendering({ page, ...defaultProps })
      );
      const elements = result.current.renderSections();
      expect(elements).toHaveLength(2);
    });

    it('returns empty array when no sections', () => {
      const page = makePage({ sections: [] });
      const { result } = renderHook(() =>
        useSectionRendering({ page, ...defaultProps })
      );
      const elements = result.current.renderSections();
      expect(elements).toEqual([]);
    });

    // ==========================================
    // Half-width section grouping (lines 93-122)
    // ==========================================
    it('groups two consecutive half-width sections into a single HalfWidthRow', () => {
      const page = makePage({
        sections: [
          makeSection(1, { layout: 'card-half', sort_order: 1 }),
          makeSection(2, { layout: 'card-half', sort_order: 2 }),
        ],
      });
      const { result } = renderHook(() =>
        useSectionRendering({ page, ...defaultProps })
      );
      const elements = result.current.renderSections();
      // Two half-width sections should be grouped into 1 HalfWidthRow element
      expect(elements).toHaveLength(1);
    });

    it('renders single (odd) half-width section as a single HalfWidthRow with one section', () => {
      const page = makePage({
        sections: [
          makeSection(1, { layout: 'card-half', sort_order: 1 }),
        ],
      });
      const { result } = renderHook(() =>
        useSectionRendering({ page, ...defaultProps })
      );
      const elements = result.current.renderSections();
      // One half-width section by itself should still render as a HalfWidthRow
      expect(elements).toHaveLength(1);
    });

    it('handles three half-width sections: first two grouped, third alone', () => {
      const page = makePage({
        sections: [
          makeSection(1, { layout: 'card-half', sort_order: 1 }),
          makeSection(2, { layout: 'card-half', sort_order: 2 }),
          makeSection(3, { layout: 'card-half', sort_order: 3 }),
        ],
      });
      const { result } = renderHook(() =>
        useSectionRendering({ page, ...defaultProps })
      );
      const elements = result.current.renderSections();
      // First two grouped, third alone = 2 elements
      expect(elements).toHaveLength(2);
    });

    it('handles mixed full-width and half-width sections', () => {
      const page = makePage({
        sections: [
          makeSection(1, { layout: 'card', sort_order: 1 }),
          makeSection(2, { layout: 'card-half', sort_order: 2 }),
          makeSection(3, { layout: 'card-half', sort_order: 3 }),
          makeSection(4, { layout: 'card', sort_order: 4 }),
        ],
      });
      const { result } = renderHook(() =>
        useSectionRendering({ page, ...defaultProps })
      );
      const elements = result.current.renderSections();
      // 1 full-width + 1 HalfWidthRow (2 halves) + 1 full-width = 3 elements
      expect(elements).toHaveLength(3);
    });

    it('handles half-width section followed by full-width section', () => {
      const page = makePage({
        sections: [
          makeSection(1, { layout: 'card-half', sort_order: 1 }),
          makeSection(2, { layout: 'card', sort_order: 2 }),
        ],
      });
      const { result } = renderHook(() =>
        useSectionRendering({ page, ...defaultProps })
      );
      const elements = result.current.renderSections();
      // 1 HalfWidthRow (solo half) + 1 full-width = 2 elements
      expect(elements).toHaveLength(2);
    });

    it('renders section with description', () => {
      const page = makePage({
        sections: [
          makeSection(1, { description: 'A description', layout: 'card' }),
        ],
      });
      const { result } = renderHook(() =>
        useSectionRendering({ page, ...defaultProps })
      );
      const elements = result.current.renderSections();
      expect(elements).toHaveLength(1);
    });
  });

  // ==========================================
  // getAlignmentClasses coverage (lines 17-21)
  // ==========================================
  describe('alignment classes in rendered sections', () => {
    it('renders with center title alignment', () => {
      const page = makePage({
        sections: [
          makeSection(1, { title_alignment: 'center', layout: 'card' }),
        ],
      });
      const { result } = renderHook(() =>
        useSectionRendering({ page, ...defaultProps })
      );
      const elements = result.current.renderSections();
      expect(elements).toHaveLength(1);
    });

    it('renders with right title alignment', () => {
      const page = makePage({
        sections: [
          makeSection(1, { title_alignment: 'right', layout: 'card' }),
        ],
      });
      const { result } = renderHook(() =>
        useSectionRendering({ page, ...defaultProps })
      );
      const elements = result.current.renderSections();
      expect(elements).toHaveLength(1);
    });

    it('renders with left (default) title alignment', () => {
      const page = makePage({
        sections: [
          makeSection(1, { title_alignment: 'left', layout: 'card' }),
        ],
      });
      const { result } = renderHook(() =>
        useSectionRendering({ page, ...defaultProps })
      );
      const elements = result.current.renderSections();
      expect(elements).toHaveLength(1);
    });
  });
});
