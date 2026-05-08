import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LeftLayout } from '../LeftLayout';

const defaultProps = {
  page: { title: 'Test Title', tagline: 'Test Tagline' } as any,
  heightClass: 'min-h-screen',
  animationClass: 'animate-fade-in-up',
  animationSpeedClass: 'speed-normal',
  fontHeading: 'Arial',
  backgroundNode: <div data-testid="bg" />,
  heroLogoNode: <div data-testid="logo" />,
  infoNode: <div data-testid="info" />,
  ctaNode: <div data-testid="cta" />,
  shadowNode: <div data-testid="shadow" />,
  scrollNode: <div data-testid="scroll" />,
  showTitle: true,
  showTagline: true,
};

describe('LeftLayout', () => {
  it('renders all child nodes and title/tagline', () => {
    render(<LeftLayout {...defaultProps} />);
    expect(screen.getByText('Test Title')).toBeInTheDocument();
    expect(screen.getByText('Test Tagline')).toBeInTheDocument();
    expect(screen.getByTestId('bg')).toBeInTheDocument();
    expect(screen.getByTestId('logo')).toBeInTheDocument();
    expect(screen.getByTestId('info')).toBeInTheDocument();
    expect(screen.getByTestId('cta')).toBeInTheDocument();
    expect(screen.getByTestId('shadow')).toBeInTheDocument();
    expect(screen.getByTestId('scroll')).toBeInTheDocument();
  });

  it('hides title with sr-only when showTitle is false', () => {
    render(<LeftLayout {...defaultProps} showTitle={false} />);
    expect(screen.getByText('Test Title').className).toContain('sr-only');
  });

  it('hides tagline with sr-only when showTagline is false', () => {
    render(<LeftLayout {...defaultProps} showTagline={false} />);
    expect(screen.getByText('Test Tagline').className).toContain('sr-only');
  });

  it('does not render title when page.title is falsy', () => {
    render(<LeftLayout {...defaultProps} page={{ ...defaultProps.page, title: '' }} />);
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('does not render tagline when page.tagline is falsy', () => {
    render(<LeftLayout {...defaultProps} page={{ ...defaultProps.page, tagline: '' }} />);
    expect(screen.queryByText('Test Tagline')).not.toBeInTheDocument();
  });

  it('applies the heightClass to the section element', () => {
    const { container } = render(<LeftLayout {...defaultProps} />);
    const section = container.querySelector('section');
    expect(section).toHaveClass('min-h-screen');
  });
});
