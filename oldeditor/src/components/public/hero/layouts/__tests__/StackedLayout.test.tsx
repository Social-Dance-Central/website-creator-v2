import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StackedLayout } from '../StackedLayout';

const defaultProps = {
  page: { title: 'Stacked Title', tagline: 'Stacked Tagline', hero_background_type: 'image' } as any,
  heightClass: 'min-h-screen',
  showMediaCard: false,
  hasMedia: false,
  animationClass: 'animate-fade-in-up',
  animationSpeedClass: 'speed-normal',
  fontHeading: 'Arial',
  effectiveHeroImage: 'https://example.com/hero.jpg',
  backgroundNode: <div data-testid="bg" />,
  heroLogoNode: <div data-testid="logo" />,
  infoNodeCentered: <div data-testid="info" />,
  ctaNodeCentered: <div data-testid="cta" />,
  shadowNode: <div data-testid="shadow" />,
  scrollNode: <div data-testid="scroll" />,
  showTitle: true,
  showTagline: true,
};

describe('StackedLayout', () => {
  it('renders title, tagline, and all child nodes', () => {
    render(<StackedLayout {...defaultProps} />);
    expect(screen.getByText('Stacked Title')).toBeInTheDocument();
    expect(screen.getByText('Stacked Tagline')).toBeInTheDocument();
    expect(screen.getByTestId('bg')).toBeInTheDocument();
    expect(screen.getByTestId('logo')).toBeInTheDocument();
    expect(screen.getByTestId('info')).toBeInTheDocument();
    expect(screen.getByTestId('cta')).toBeInTheDocument();
    expect(screen.getByTestId('shadow')).toBeInTheDocument();
    expect(screen.getByTestId('scroll')).toBeInTheDocument();
  });

  it('renders media image when showMediaCard and hasMedia are true', () => {
    render(<StackedLayout {...defaultProps} showMediaCard={true} hasMedia={true} />);
    const img = screen.getByRole('img');
    expect(img.getAttribute('src')).toBe('https://example.com/hero.jpg');
  });

  it('renders video when showMediaCard, hasMedia, and video background', () => {
    render(
      <StackedLayout
        {...defaultProps}
        showMediaCard={true}
        hasMedia={true}
        page={{ ...defaultProps.page, hero_background_type: 'video', hero_video: 'https://example.com/vid.mp4' }}
      />
    );
    const source = document.querySelector('source');
    expect(source?.getAttribute('src')).toBe('https://example.com/vid.mp4');
  });

  it('does not render media when showMediaCard is false', () => {
    render(<StackedLayout {...defaultProps} showMediaCard={false} hasMedia={true} />);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('hides title with sr-only when showTitle is false', () => {
    render(<StackedLayout {...defaultProps} showTitle={false} />);
    expect(screen.getByText('Stacked Title').className).toContain('sr-only');
  });

  it('hides tagline with sr-only when showTagline is false', () => {
    render(<StackedLayout {...defaultProps} showTagline={false} />);
    expect(screen.getByText('Stacked Tagline').className).toContain('sr-only');
  });

  it('does not render title when page.title is falsy', () => {
    render(<StackedLayout {...defaultProps} page={{ ...defaultProps.page, title: '' }} />);
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('does not render tagline when page.tagline is falsy', () => {
    render(<StackedLayout {...defaultProps} page={{ ...defaultProps.page, tagline: '' }} />);
    expect(screen.queryByText('Stacked Tagline')).not.toBeInTheDocument();
  });

  it('applies the heightClass to the section element', () => {
    const { container } = render(<StackedLayout {...defaultProps} />);
    const section = container.querySelector('section');
    expect(section).toHaveClass('min-h-screen');
  });
});
