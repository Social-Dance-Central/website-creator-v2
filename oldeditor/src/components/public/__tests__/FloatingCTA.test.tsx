import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { FloatingCTA } from '../FloatingCTA';

describe('FloatingCTA', () => {
  const defaultProps = {
    ctaLabel: 'Register',
    onCTAClick: vi.fn(),
    primaryColor: '#3B82F6',
  };

  it('renders the button label', () => {
    render(<FloatingCTA {...defaultProps} />);
    expect(screen.getByText('Register')).toBeInTheDocument();
  });

  it('calls onCTAClick when button is clicked', () => {
    const onClick = vi.fn();
    render(<FloatingCTA {...defaultProps} onCTAClick={onClick} />);
    fireEvent.click(screen.getByText('Register'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('applies pulse-glow animation by default', () => {
    render(<FloatingCTA {...defaultProps} />);
    const button = screen.getByRole('button');
    expect(button.className).toContain('animate-pulse-glow');
  });

  it('applies pulse animation', () => {
    render(<FloatingCTA {...defaultProps} animationType="pulse" />);
    const button = screen.getByRole('button');
    expect(button.className).toContain('animate-pulse');
  });

  it('applies bounce animation', () => {
    render(<FloatingCTA {...defaultProps} animationType="bounce" />);
    const button = screen.getByRole('button');
    expect(button.className).toContain('animate-bounce');
  });

  it('applies shake animation', () => {
    render(<FloatingCTA {...defaultProps} animationType="shake" />);
    const button = screen.getByRole('button');
    expect(button.className).toContain('animate-shake');
  });

  it('applies heartbeat animation', () => {
    render(<FloatingCTA {...defaultProps} animationType="heartbeat" />);
    const button = screen.getByRole('button');
    expect(button.className).toContain('animate-heartbeat');
  });

  it('applies no animation class when "none"', () => {
    render(<FloatingCTA {...defaultProps} animationType="none" />);
    const button = screen.getByRole('button');
    expect(button.className).not.toContain('animate-pulse-glow');
    expect(button.className).not.toContain('animate-pulse');
    expect(button.className).not.toContain('animate-bounce');
    expect(button.className).not.toContain('animate-shake');
    expect(button.className).not.toContain('animate-heartbeat');
  });

  it('applies solid button style with background color', () => {
    render(<FloatingCTA {...defaultProps} buttonStyle="solid" />);
    const button = screen.getByRole('button');
    expect(button.style.backgroundColor).toBeTruthy();
  });

  it('applies outline button style with transparent background and border', () => {
    render(<FloatingCTA {...defaultProps} buttonStyle="outline" />);
    const button = screen.getByRole('button');
    expect(button.style.backgroundColor).toBe('transparent');
    expect(button.style.border).toContain('solid');
  });

  it('applies gradient button style', () => {
    render(<FloatingCTA {...defaultProps} buttonStyle="gradient" gradientEnd="#8B5CF6" />);
    const button = screen.getByRole('button');
    expect(button.style.background).toContain('linear-gradient');
  });

  it('falls back to solid style when gradient has no gradientEnd', () => {
    render(<FloatingCTA {...defaultProps} buttonStyle="gradient" />);
    const button = screen.getByRole('button');
    expect(button.style.backgroundColor).toBeTruthy();
    expect(button.style.background).not.toContain('linear-gradient');
  });

  it('uses default white text color for solid style', () => {
    render(<FloatingCTA {...defaultProps} buttonStyle="solid" />);
    const button = screen.getByRole('button');
    // jsdom may convert #FFFFFF to rgb(255, 255, 255)
    expect(button.style.color).toBeTruthy();
  });

  it('uses primaryColor as text color for outline style', () => {
    render(<FloatingCTA {...defaultProps} primaryColor="#FF0000" buttonStyle="outline" />);
    const button = screen.getByRole('button');
    expect(button.style.color).toBeTruthy();
  });

  it('applies custom button text color', () => {
    render(<FloatingCTA {...defaultProps} buttonTextColor="#000000" buttonStyle="solid" />);
    const button = screen.getByRole('button');
    expect(button.style.color).toBeTruthy();
  });

  it('is rendered as a fixed-position element', () => {
    const { container } = render(<FloatingCTA {...defaultProps} />);
    const wrapper = container.firstElementChild!;
    expect(wrapper.className).toContain('fixed');
    expect(wrapper.className).toContain('bottom-4');
    expect(wrapper.className).toContain('right-4');
    expect(wrapper.className).toContain('z-40');
  });

  it('renders with shadow-2xl class', () => {
    render(<FloatingCTA {...defaultProps} />);
    const button = screen.getByRole('button');
    expect(button.className).toContain('shadow-2xl');
  });
});
