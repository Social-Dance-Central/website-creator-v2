import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { SectionDivider } from '../SectionDivider';

// Mock the colorUtils module
vi.mock('@/lib/public/colorUtils', () => ({
  toCSS: (color: unknown) => {
    if (typeof color !== 'string' || !color) return 'transparent';
    if (color.startsWith('#')) return color;
    return `hsl(${color})`;
  },
}));

describe('SectionDivider', () => {
  it('returns null for type "none"', () => {
    const { container } = render(<SectionDivider type="none" />);
    expect(container.innerHTML).toBe('');
  });

  it('renders SVG for wave type', () => {
    const { container } = render(<SectionDivider type="wave" />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    const paths = container.querySelectorAll('path');
    expect(paths.length).toBe(3); // wave has 3 paths
  });

  it('renders SVG for slant type', () => {
    const { container } = render(<SectionDivider type="slant" />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    const paths = container.querySelectorAll('path');
    expect(paths.length).toBe(1);
  });

  it('renders SVG for curve type', () => {
    const { container } = render(<SectionDivider type="curve" />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    const paths = container.querySelectorAll('path');
    expect(paths.length).toBe(1);
  });

  it('renders SVG for triangle type', () => {
    const { container } = render(<SectionDivider type="triangle" />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    const paths = container.querySelectorAll('path');
    expect(paths.length).toBe(1);
  });

  it('renders glow divider for glow type', () => {
    const { container } = render(<SectionDivider type="glow" color="#FF0000" />);
    const svg = container.querySelector('svg');
    expect(svg).not.toBeInTheDocument();
    const wrapper = container.querySelector('.overflow-visible');
    expect(wrapper).toBeInTheDocument();
  });

  it('renders shadow divider for shadow type', () => {
    const { container } = render(<SectionDivider type="shadow" />);
    const svg = container.querySelector('svg');
    expect(svg).not.toBeInTheDocument();
    const wrapper = container.querySelector('.overflow-visible');
    expect(wrapper).toBeInTheDocument();
  });

  it('applies fill color from color prop to SVG paths', () => {
    const { container } = render(<SectionDivider type="slant" color="#3B82F6" />);
    const path = container.querySelector('path');
    expect(path?.getAttribute('fill')).toBe('#3B82F6');
  });

  it('uses transparent as fill when no color prop (toCSS returns transparent for undefined)', () => {
    const { container } = render(<SectionDivider type="slant" />);
    const path = container.querySelector('path');
    // toCSS(undefined) returns "transparent"
    expect(path?.getAttribute('fill')).toBe('transparent');
  });

  it('applies flip transform via rotate(180deg)', () => {
    const { container } = render(<SectionDivider type="wave" flip={true} />);
    const svg = container.querySelector('svg');
    expect(svg?.style.transform).toBe('rotate(180deg)');
  });

  it('does not apply transform when flip is false', () => {
    const { container } = render(<SectionDivider type="wave" flip={false} />);
    const svg = container.querySelector('svg');
    expect(svg?.style.transform).toBe('');
  });

  it('does not apply transform when flip is not set', () => {
    const { container } = render(<SectionDivider type="wave" />);
    const svg = container.querySelector('svg');
    expect(svg?.style.transform).toBe('');
  });

  it('falls back to none for invalid type', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container } = render(<SectionDivider type={'invalid' as any} />);
    expect(container.innerHTML).toBe('');
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it('glow divider uses boxShadow style', () => {
    const { container } = render(<SectionDivider type="glow" color="#FF0000" />);
    const glowLine = container.querySelector('.h-px');
    expect(glowLine?.getAttribute('style')).toContain('box-shadow');
  });

  it('shadow divider uses gradient and filter styles', () => {
    const { container } = render(<SectionDivider type="shadow" />);
    const shadowDiv = container.querySelector('.h-6');
    expect(shadowDiv?.getAttribute('style')).toContain('linear-gradient');
    expect(shadowDiv?.getAttribute('style')).toContain('filter');
  });

  it('shadow divider renders sharp edge line', () => {
    const { container } = render(<SectionDivider type="shadow" />);
    const edgeLine = container.querySelector('.h-px');
    expect(edgeLine).toBeInTheDocument();
  });

  it('glow divider adjusts for card-half layout', () => {
    const { container } = render(
      <SectionDivider type="glow" color="#FF0000" layout="card-half" />
    );
    const glowLine = container.querySelector('.h-px');
    const style = glowLine?.getAttribute('style') || '';
    expect(style).toContain('box-shadow');
  });

  it('glow divider uses gradient for full-width layout', () => {
    const { container } = render(
      <SectionDivider type="glow" color="#FF0000" layout="full-width" />
    );
    const glowLine = container.querySelector('.h-px');
    const style = glowLine?.getAttribute('style') || '';
    expect(style).toContain('linear-gradient');
  });

  it('applies subtle intensity for glow', () => {
    const { container } = render(
      <SectionDivider type="glow" color="#FF0000" intensity="subtle" />
    );
    const wrapper = container.querySelector('.overflow-visible');
    expect(wrapper).toBeInTheDocument();
  });

  it('applies strong intensity for glow', () => {
    const { container } = render(
      <SectionDivider type="glow" color="#FF0000" intensity="strong" />
    );
    const wrapper = container.querySelector('.overflow-visible');
    expect(wrapper).toBeInTheDocument();
  });

  it('SVG dividers have w-full class', () => {
    const { container } = render(<SectionDivider type="wave" />);
    const svg = container.querySelector('svg');
    expect(svg?.className.baseVal).toContain('w-full');
  });

  it('SVG dividers wrapper has overflow-hidden', () => {
    const { container } = render(<SectionDivider type="curve" />);
    const wrapper = container.firstElementChild;
    expect(wrapper?.className).toContain('overflow-hidden');
  });

  it('falls back to normal for invalid intensity', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container } = render(
      <SectionDivider type="glow" color="#FF0000" intensity={'invalid' as any} />
    );
    // Should still render (using "normal" fallback)
    const wrapper = container.querySelector('.overflow-visible');
    expect(wrapper).toBeInTheDocument();
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining('[SectionDivider] Invalid divider intensity'),
      expect.anything()
    );
    consoleSpy.mockRestore();
  });
});
