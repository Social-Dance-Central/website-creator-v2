import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BottomCTA } from '../BottomCTA';

describe('BottomCTA', () => {
  const defaultProps = {
    ctaLabel: 'Sign Up Now',
    onCTAClick: vi.fn(),
    primaryColor: '#3B82F6',
  };

  it('renders the heading', () => {
    render(<BottomCTA {...defaultProps} heading="Join Our Studio" />);
    expect(screen.getByText('Join Our Studio')).toBeInTheDocument();
  });

  it('renders default heading when not provided', () => {
    render(<BottomCTA {...defaultProps} />);
    expect(screen.getByText('Ready to Join?')).toBeInTheDocument();
  });

  it('renders the description', () => {
    render(<BottomCTA {...defaultProps} description="Come dance with us!" />);
    expect(screen.getByText('Come dance with us!')).toBeInTheDocument();
  });

  it('renders default description when not provided', () => {
    render(<BottomCTA {...defaultProps} />);
    expect(screen.getByText("Don't miss out on this amazing experience. Secure your spot now!")).toBeInTheDocument();
  });

  it('renders the CTA button label', () => {
    render(<BottomCTA {...defaultProps} />);
    expect(screen.getByText('Sign Up Now')).toBeInTheDocument();
  });

  it('calls onCTAClick when button is clicked', () => {
    const onClick = vi.fn();
    render(<BottomCTA {...defaultProps} onCTAClick={onClick} />);
    fireEvent.click(screen.getByText('Sign Up Now'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('applies pulse-glow animation by default', () => {
    render(<BottomCTA {...defaultProps} />);
    const button = screen.getByRole('button');
    expect(button.className).toContain('animate-pulse-glow');
  });

  it('applies pulse animation', () => {
    render(<BottomCTA {...defaultProps} animationType="pulse" />);
    const button = screen.getByRole('button');
    expect(button.className).toContain('animate-pulse');
  });

  it('applies bounce animation', () => {
    render(<BottomCTA {...defaultProps} animationType="bounce" />);
    const button = screen.getByRole('button');
    expect(button.className).toContain('animate-bounce');
  });

  it('applies shake animation', () => {
    render(<BottomCTA {...defaultProps} animationType="shake" />);
    const button = screen.getByRole('button');
    expect(button.className).toContain('animate-shake');
  });

  it('applies heartbeat animation', () => {
    render(<BottomCTA {...defaultProps} animationType="heartbeat" />);
    const button = screen.getByRole('button');
    expect(button.className).toContain('animate-heartbeat');
  });

  it('applies no animation class when "none"', () => {
    render(<BottomCTA {...defaultProps} animationType="none" />);
    const button = screen.getByRole('button');
    expect(button.className).not.toContain('animate-pulse-glow');
    expect(button.className).not.toContain('animate-pulse');
    expect(button.className).not.toContain('animate-bounce');
  });

  it('applies solid button style with background color', () => {
    render(<BottomCTA {...defaultProps} buttonStyle="solid" />);
    const button = screen.getByRole('button');
    expect(button.style.backgroundColor).toBeTruthy();
  });

  it('applies outline button style with border', () => {
    render(<BottomCTA {...defaultProps} buttonStyle="outline" />);
    const button = screen.getByRole('button');
    expect(button.style.backgroundColor).toBe('transparent');
    expect(button.style.border).toContain('solid');
  });

  it('applies gradient button style', () => {
    render(<BottomCTA {...defaultProps} buttonStyle="gradient" gradientEnd="#8B5CF6" />);
    const button = screen.getByRole('button');
    expect(button.style.background).toContain('linear-gradient');
  });

  it('falls back to solid style when gradient has no gradientEnd', () => {
    render(<BottomCTA {...defaultProps} buttonStyle="gradient" />);
    const button = screen.getByRole('button');
    expect(button.style.backgroundColor).toBeTruthy();
    expect(button.style.background).not.toContain('linear-gradient');
  });

  it('applies solid background style', () => {
    render(<BottomCTA {...defaultProps} bgType="solid" bgColor="#FF0000" />);
    const section = screen.getByRole('button').closest('section')!;
    expect(section.style.backgroundColor).toBeTruthy();
  });

  it('applies gradient background style', () => {
    render(
      <BottomCTA
        {...defaultProps}
        bgType="gradient"
        bgGradientStart="#3B82F6"
        bgGradientEnd="#8B5CF6"
      />
    );
    const section = screen.getByRole('button').closest('section')!;
    expect(section.style.background).toContain('linear-gradient');
  });

  it('applies image background style', () => {
    render(<BottomCTA {...defaultProps} bgType="image" bgImage="https://example.com/bg.jpg" />);
    const section = screen.getByRole('button').closest('section')!;
    // jsdom wraps url value in quotes: url("https://...")
    expect(section.style.backgroundImage).toContain('example.com/bg.jpg');
  });

  it('renders image overlay for image background', () => {
    const { container } = render(
      <BottomCTA {...defaultProps} bgType="image" bgImage="https://example.com/bg.jpg" />
    );
    const overlay = container.querySelector('.bg-black\\/50');
    expect(overlay).toBeInTheDocument();
  });

  it('does not render image overlay when bgType is not image', () => {
    const { container } = render(<BottomCTA {...defaultProps} bgType="solid" />);
    const overlay = container.querySelector('.bg-black\\/50');
    expect(overlay).not.toBeInTheDocument();
  });

  it('applies text-white class for solid/gradient/image backgrounds', () => {
    render(<BottomCTA {...defaultProps} bgType="solid" />);
    const section = screen.getByRole('button').closest('section')!;
    expect(section.className).toContain('text-white');
  });

  it('applies custom button text color', () => {
    render(<BottomCTA {...defaultProps} buttonTextColor="#000000" buttonStyle="solid" />);
    const button = screen.getByRole('button');
    expect(button.style.color).toBeTruthy();
  });

  it('h2 heading does not have font-heading class (inherits from CSS variable)', () => {
    render(<BottomCTA {...defaultProps} heading="Join Us" />);
    const heading = screen.getByText('Join Us');
    expect(heading.tagName).toBe('H2');
    expect(heading.className).not.toContain('font-heading');
  });
});
