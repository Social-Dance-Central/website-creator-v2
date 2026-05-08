import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { HeroCTAButtons } from '../HeroCTAButtons';

// Mock Button component
vi.mock('@/components/ui/button', () => ({
  Button: ({ children, onClick, ...props }: any) => (
    <button onClick={onClick} data-variant={props.variant}>{children}</button>
  ),
}));

const defaultProps = {
  mainCtaLabel: 'Sign Up',
  handleCTA: vi.fn(),
  getCtaAnimationClass: () => 'cta-anim',
  getAnimationSpeedClass: () => 'speed-normal',
  getButtonStyle: () => ({ backgroundColor: '#f00' }),
  handleSecondaryClick: vi.fn(),
  centered: true,
};

describe('HeroCTAButtons', () => {
  it('renders main CTA button with label', () => {
    render(<HeroCTAButtons {...defaultProps} />);
    expect(screen.getByText('Sign Up')).toBeInTheDocument();
  });

  it('calls handleCTA when main button is clicked', () => {
    const handleCTA = vi.fn();
    render(<HeroCTAButtons {...defaultProps} handleCTA={handleCTA} />);
    fireEvent.click(screen.getByText('Sign Up'));
    expect(handleCTA).toHaveBeenCalled();
  });

  it('does not render main CTA when mainCtaLabel is null', () => {
    render(<HeroCTAButtons {...defaultProps} mainCtaLabel={null} />);
    expect(screen.queryByText('Sign Up')).not.toBeInTheDocument();
  });

  it('renders secondary link button when heroLink is provided', () => {
    const heroLink = { label: 'Learn More', target: 'https://example.com', type: 'url', showInHero: true };
    render(<HeroCTAButtons {...defaultProps} heroLink={heroLink} />);
    expect(screen.getByText('Learn More')).toBeInTheDocument();
  });

  it('calls handleSecondaryClick when secondary button is clicked', () => {
    const handleSecondaryClick = vi.fn();
    const heroLink = { label: 'Learn More', target: 'https://example.com', type: 'url', showInHero: true };
    render(<HeroCTAButtons {...defaultProps} heroLink={heroLink} handleSecondaryClick={handleSecondaryClick} />);
    fireEvent.click(screen.getByText('Learn More'));
    expect(handleSecondaryClick).toHaveBeenCalledWith(heroLink);
  });

  it('does not render secondary button when heroLink is undefined', () => {
    render(<HeroCTAButtons {...defaultProps} heroLink={undefined} />);
    expect(screen.queryByText('Learn More')).not.toBeInTheDocument();
  });

  it('applies justify-center when centered is true', () => {
    const { container } = render(<HeroCTAButtons {...defaultProps} centered={true} />);
    expect(container.firstChild).toHaveClass('justify-center');
  });

  it('applies justify-start when centered is false', () => {
    const { container } = render(<HeroCTAButtons {...defaultProps} centered={false} />);
    expect(container.firstChild).toHaveClass('justify-start');
  });
});
