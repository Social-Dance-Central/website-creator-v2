import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CenteredLayout } from '../CenteredLayout';

const defaultProps = {
  page: { title: 'Test Title', tagline: 'Test Tagline' } as any,
  heightClass: 'min-h-screen',
  animationClass: 'animate-fade-in-up',
  animationSpeedClass: 'speed-normal',
  fontHeading: 'Arial',
  backgroundNode: <div data-testid="bg" />,
  heroLogoNode: <div data-testid="logo" />,
  infoNodeCentered: <div data-testid="info" />,
  ctaNodeCentered: <div data-testid="cta" />,
  shadowNode: <div data-testid="shadow" />,
  scrollNode: <div data-testid="scroll" />,
  showTitle: true,
  showTagline: true,
};

describe('CenteredLayout', () => {
  it('renders title and tagline visibly by default', () => {
    render(<CenteredLayout {...defaultProps} />);
    expect(screen.getByText('Test Title')).toBeInTheDocument();
    expect(screen.getByText('Test Title').className).not.toContain('sr-only');
    expect(screen.getByText('Test Tagline')).toBeInTheDocument();
    expect(screen.getByText('Test Tagline').className).not.toContain('sr-only');
  });

  it('hides title with sr-only when showTitle is false', () => {
    render(<CenteredLayout {...defaultProps} showTitle={false} />);
    expect(screen.getByText('Test Title').className).toContain('sr-only');
  });

  it('hides tagline with sr-only when showTagline is false', () => {
    render(<CenteredLayout {...defaultProps} showTagline={false} />);
    expect(screen.getByText('Test Tagline').className).toContain('sr-only');
  });

  it('renders languageSwitcherNode when provided', () => {
    render(
      <CenteredLayout
        {...defaultProps}
        languageSwitcherNode={<div data-testid="lang-switcher">EN</div>}
      />
    );
    expect(screen.getByTestId('lang-switcher')).toBeInTheDocument();
  });

  it('does not render language switcher wrapper when languageSwitcherNode is undefined', () => {
    const { container: _container } = render(<CenteredLayout {...defaultProps} />);
    // The wrapper div with mt-6 should not exist
    expect(screen.queryByTestId('lang-switcher')).not.toBeInTheDocument();
  });
});
