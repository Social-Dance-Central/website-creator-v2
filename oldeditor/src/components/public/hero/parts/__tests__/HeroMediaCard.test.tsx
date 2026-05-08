import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HeroMediaCard } from '../HeroMediaCard';

vi.mock('@/lib/public/colorUtils', () => ({
  toCSS: vi.fn((v: string) => v),
}));

const defaultProps = {
  page: {
    title: 'Test Event',
    hero_background_type: 'image',
  } as any,
  effectiveHeroImage: 'https://example.com/hero.jpg',
  effectiveColorAccent: '#00f',
  animationStyle: 'fade',
  getAnimationSpeedClass: () => 'speed-normal',
  hasMedia: true,
};

describe('HeroMediaCard', () => {
  it('returns null when hasMedia is false', () => {
    const { container } = render(<HeroMediaCard {...defaultProps} hasMedia={false} />);
    expect(container.innerHTML).toBe('');
  });

  it('renders image when background type is image and effectiveHeroImage is provided', () => {
    render(<HeroMediaCard {...defaultProps} />);
    const img = screen.getByRole('img');
    expect(img).toBeInTheDocument();
    expect(img.getAttribute('src')).toBe('https://example.com/hero.jpg');
    expect(img.getAttribute('alt')).toBe('Test Event');
  });

  it('renders video when background type is video and hero_video is set', () => {
    render(
      <HeroMediaCard
        {...defaultProps}
        page={{ ...defaultProps.page, hero_background_type: 'video', hero_video: 'https://example.com/video.mp4' }}
      />
    );
    const video = document.querySelector('video');
    expect(video).toBeTruthy();
    const source = document.querySelector('source');
    expect(source?.getAttribute('src')).toBe('https://example.com/video.mp4');
  });

  it('uses "Hero" as fallback alt text when page.title is not set', () => {
    render(
      <HeroMediaCard
        {...defaultProps}
        page={{ ...defaultProps.page, title: '' }}
      />
    );
    const img = screen.getByRole('img');
    expect(img.getAttribute('alt')).toBe('Hero');
  });

  it('applies animation class when animationStyle is not "none"', () => {
    const { container } = render(<HeroMediaCard {...defaultProps} animationStyle="fade" />);
    expect(container.firstChild).toHaveClass('animate-fade-in-up');
  });

  it('does not apply animation class when animationStyle is "none"', () => {
    const { container } = render(<HeroMediaCard {...defaultProps} animationStyle="none" />);
    expect(container.firstChild).not.toHaveClass('animate-fade-in-up');
  });

  it('renders null image section when neither video nor image available', () => {
    const { container } = render(
      <HeroMediaCard
        {...defaultProps}
        page={{ ...defaultProps.page, hero_background_type: 'image' }}
        effectiveHeroImage=""
      />
    );
    // hasMedia is still true but no image or video rendered inside the card
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(container.querySelector('video')).not.toBeInTheDocument();
  });

  it('renders decorative glow div with accent color', () => {
    const { container } = render(<HeroMediaCard {...defaultProps} />);
    const glowDiv = container.querySelector('.blur-2xl');
    expect(glowDiv).toBeTruthy();
    // JSDOM converts hex colors to rgb in style attributes
    expect(glowDiv?.getAttribute('style')).toContain('background-color');
  });
});
