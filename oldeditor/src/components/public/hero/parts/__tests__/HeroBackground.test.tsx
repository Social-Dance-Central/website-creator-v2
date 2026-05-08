import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { HeroBackground } from '../HeroBackground';

vi.mock('@/lib/public/colorUtils', () => ({
  toCSS: vi.fn((v: string) => v),
}));

const defaultProps = {
  page: { hero_background_type: 'image' } as any,
  effectiveHeroImage: 'https://example.com/hero.jpg',
  effectiveColorHeroOverlay: 'rgba(0,0,0,0.5)',
  effectiveColorPrimary: '#ff0000',
  effectiveColorGradientEnd: '#0000ff',
  getGradientStyle: (start: string, end: string) => `linear-gradient(${start}, ${end})`,
};

describe('HeroBackground', () => {
  it('renders image background when type is image and image exists', () => {
    const { container } = render(<HeroBackground {...defaultProps} />);
    const bgDiv = container.querySelector('[style*="background-image"]');
    expect(bgDiv).not.toBeNull();
  });

  it('renders gradient background when no image and not video', () => {
    const { container } = render(
      <HeroBackground
        {...defaultProps}
        effectiveHeroImage=""
        page={{ hero_background_type: 'gradient' } as any}
      />
    );
    const gradientDiv = container.querySelector('[style*="linear-gradient"]');
    expect(gradientDiv).not.toBeNull();
  });

  it('renders video background when type is video with hero_video URL', () => {
    const { container } = render(
      <HeroBackground
        {...defaultProps}
        page={{ hero_background_type: 'video', hero_video: 'https://example.com/vid.mp4' } as any}
      />
    );
    const video = container.querySelector('video');
    expect(video).not.toBeNull();
    const source = container.querySelector('source');
    expect(source?.getAttribute('src')).toBe('https://example.com/vid.mp4');
  });

  it('does not render video when hero_video is missing', () => {
    const { container } = render(
      <HeroBackground
        {...defaultProps}
        page={{ hero_background_type: 'video' } as any}
      />
    );
    const video = container.querySelector('video');
    expect(video).toBeNull();
  });
});
