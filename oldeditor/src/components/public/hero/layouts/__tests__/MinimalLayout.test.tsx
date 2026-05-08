import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MinimalLayout } from '../MinimalLayout';

const defaultProps = {
  page: { title: 'Minimal Title', tagline: 'Minimal Tagline' } as any,
  heightClass: 'min-h-screen',
  animationClass: 'animate-fade-in-up',
  animationSpeedClass: 'speed-normal',
  fontHeading: 'Arial',
  minimalBackgroundNode: <div data-testid="minimal-bg" />,
  heroLogoNode: <div data-testid="logo" />,
  ctaNodeCentered: <div data-testid="cta" />,
  shadowNode: <div data-testid="shadow" />,
  scrollNode: <div data-testid="scroll" />,
  showTitle: true,
  showTagline: true,
};

describe('MinimalLayout', () => {
  it('renders title, tagline, and all child nodes', () => {
    render(<MinimalLayout {...defaultProps} />);
    expect(screen.getByText('Minimal Title')).toBeInTheDocument();
    expect(screen.getByText('Minimal Tagline')).toBeInTheDocument();
    expect(screen.getByTestId('minimal-bg')).toBeInTheDocument();
    expect(screen.getByTestId('logo')).toBeInTheDocument();
    expect(screen.getByTestId('cta')).toBeInTheDocument();
    expect(screen.getByTestId('shadow')).toBeInTheDocument();
    expect(screen.getByTestId('scroll')).toBeInTheDocument();
  });

  it('hides title with sr-only when showTitle is false', () => {
    render(<MinimalLayout {...defaultProps} showTitle={false} />);
    expect(screen.getByText('Minimal Title').className).toContain('sr-only');
  });

  it('hides tagline with sr-only when showTagline is false', () => {
    render(<MinimalLayout {...defaultProps} showTagline={false} />);
    expect(screen.getByText('Minimal Tagline').className).toContain('sr-only');
  });

  it('does not render title when page.title is falsy', () => {
    render(<MinimalLayout {...defaultProps} page={{ ...defaultProps.page, title: '' }} />);
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('does not render tagline when page.tagline is falsy', () => {
    render(<MinimalLayout {...defaultProps} page={{ ...defaultProps.page, tagline: '' }} />);
    expect(screen.queryByText('Minimal Tagline')).not.toBeInTheDocument();
  });

  it('applies the heightClass to the section element', () => {
    const { container } = render(<MinimalLayout {...defaultProps} />);
    const section = container.querySelector('section');
    expect(section).toHaveClass('min-h-screen');
  });
});
