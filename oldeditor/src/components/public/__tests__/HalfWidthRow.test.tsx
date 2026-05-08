import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HalfWidthRow } from '../HalfWidthRow';
import type { Section, EffectiveColors } from '@/types/page';

// Mock SectionWrapper to pass through children
vi.mock('../sections/SectionWrapper', () => ({
  SectionWrapper: ({ children, id }: any) => (
    <div data-testid={`wrapper-${id}`}>{children}</div>
  ),
}));

// Mock SectionDivider
vi.mock('../SectionDivider', () => ({
  SectionDivider: ({ type }: any) => <div data-testid="divider" data-type={type} />,
}));

const makeSection = (id: number, overrides: Partial<Section> = {}): Section => ({
  id,
  type: 'about',
  label: `Section ${id}`,
  show: true,
  sort_order: id,
  layout: 'card-half',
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

const defaultProps = {
  colors: defaultColors,
  styleSettings: { fontHeading: 'Open Sans' },
  borderRadius: '0.5rem',
  boxShadow: 'none',
  borderColor: '#E2E8F0',
  glowEnabled: false,
  getSectionAnimationClass: () => '',
  getAnimationSpeedClass: () => '',
  renderSection: (section: Section) => <div data-testid={`rendered-${section.id}`}>{section.label}</div>,
  startIndex: 0,
};

describe('HalfWidthRow', () => {
  it('renders sections in a row', () => {
    render(
      <HalfWidthRow
        {...defaultProps}
        sections={[makeSection(1), makeSection(2)]}
      />
    );
    // Label appears in both h2 and renderSection output
    expect(screen.getAllByText('Section 1').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Section 2').length).toBeGreaterThanOrEqual(1);
  });

  it('calls renderSection for each section', () => {
    render(
      <HalfWidthRow
        {...defaultProps}
        sections={[makeSection(1), makeSection(2)]}
      />
    );
    expect(screen.getByTestId('rendered-1')).toBeDefined();
    expect(screen.getByTestId('rendered-2')).toBeDefined();
  });

  it('renders section divider when last section has divider', () => {
    render(
      <HalfWidthRow
        {...defaultProps}
        sections={[makeSection(1), makeSection(2, { divider_type: 'wave' })]}
      />
    );
    expect(screen.getByTestId('divider')).toBeDefined();
  });

  it('does not render divider when type is "none"', () => {
    render(
      <HalfWidthRow
        {...defaultProps}
        sections={[makeSection(1), makeSection(2, { divider_type: 'none' })]}
      />
    );
    expect(screen.queryByTestId('divider')).toBeNull();
  });

  it('renders section description when present', () => {
    render(
      <HalfWidthRow
        {...defaultProps}
        sections={[makeSection(1, { description: 'A great section' })]}
      />
    );
    const { container } = render(
      <HalfWidthRow
        {...defaultProps}
        sections={[makeSection(1, { description: 'My description' })]}
      />
    );
    // Description rendered via dangerouslySetInnerHTML
    const descEl = container.querySelector('p.text-sm');
    expect(descEl).not.toBeNull();
  });

  it('applies center alignment when title_alignment is center', () => {
    const { container } = render(
      <HalfWidthRow
        {...defaultProps}
        sections={[makeSection(1, { title_alignment: 'center' })]}
      />
    );
    const heading = container.querySelector('h2');
    expect(heading?.className).toContain('text-center');
  });

  it('applies right alignment when title_alignment is right', () => {
    const { container } = render(
      <HalfWidthRow
        {...defaultProps}
        sections={[makeSection(1, { title_alignment: 'right' })]}
      />
    );
    const heading = container.querySelector('h2');
    expect(heading?.className).toContain('text-right');
  });
});
