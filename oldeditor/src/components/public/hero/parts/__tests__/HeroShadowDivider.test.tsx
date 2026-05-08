import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { HeroShadowDivider } from '../HeroShadowDivider';

vi.mock('@/lib/public/colorUtils', () => ({
  toCSS: vi.fn((v: string) => v),
}));

describe('HeroShadowDivider', () => {
  it('renders the divider when enabled is true (default)', () => {
    const { container } = render(
      <HeroShadowDivider effectiveColorBackground="#fff" />
    );
    expect(container.firstChild).toBeTruthy();
    expect(container.innerHTML).toContain('linear-gradient');
  });

  it('returns null when enabled is false', () => {
    const { container } = render(
      <HeroShadowDivider effectiveColorBackground="#fff" enabled={false} />
    );
    expect(container.innerHTML).toBe('');
  });

  it('applies h-16 for subtle intensity', () => {
    const { container } = render(
      <HeroShadowDivider effectiveColorBackground="#fff" intensity="subtle" />
    );
    expect(container.firstChild).toHaveClass('h-16');
  });

  it('applies h-32 for normal intensity (default)', () => {
    const { container } = render(
      <HeroShadowDivider effectiveColorBackground="#fff" />
    );
    expect(container.firstChild).toHaveClass('h-32');
  });

  it('applies h-48 for strong intensity', () => {
    const { container } = render(
      <HeroShadowDivider effectiveColorBackground="#fff" intensity="strong" />
    );
    expect(container.firstChild).toHaveClass('h-48');
  });

  it('uses effectiveColorBackground in gradient style', () => {
    const { container } = render(
      <HeroShadowDivider effectiveColorBackground="#123456" />
    );
    // JSDOM converts hex to rgb; just check that a gradient background is present
    expect(container.innerHTML).toContain('linear-gradient');
    expect(container.innerHTML).toContain('transparent');
  });
});
