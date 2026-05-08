import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CountdownSection } from '../CountdownSection';

describe('CountdownSection', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows prompt when no target date', () => {
    render(<CountdownSection />);
    expect(screen.getByText(/Set a target date/i)).toBeDefined();
  });

  it('renders countdown units for future date', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));

    render(<CountdownSection targetDate="2024-12-31" targetTime="23:59" />);
    // Should show days, hours, minutes, seconds labels
    expect(screen.getByText('DAYS')).toBeDefined();
    expect(screen.getByText('HOURS')).toBeDefined();
    expect(screen.getByText('MINUTES')).toBeDefined();
    expect(screen.getByText('SECONDS')).toBeDefined();
  });

  it('shows expired text when date has passed', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2025-06-01T00:00:00Z'));

    render(<CountdownSection targetDate="2024-01-01" expiredText="It's over!" />);
    expect(screen.getByText("It's over!")).toBeDefined();
  });

  it('uses default expired text', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2025-06-01T00:00:00Z'));

    render(<CountdownSection targetDate="2024-01-01" />);
    expect(screen.getByText('Event Started!')).toBeDefined();
  });

  it('renders with cards style', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));

    const { container } = render(<CountdownSection targetDate="2024-12-31" style="cards" />);
    expect(container.innerHTML).toBeDefined();
  });

  it('renders with simple style', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));

    const { container } = render(<CountdownSection targetDate="2024-12-31" style="simple" />);
    expect(container.innerHTML).toBeDefined();
  });

  it('renders simple style with colon separators and unit labels inline', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));

    const { container } = render(
      <CountdownSection targetDate="2024-12-31" style="simple" />
    );
    // Simple style renders colon separators between units
    const colons = container.querySelectorAll('.text-muted-foreground.mx-1');
    expect(colons.length).toBe(3); // 3 separators between 4 units
    expect(screen.getByText('DAYS')).toBeDefined();
  });

  it('renders flip style with digit cards', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));

    const { container } = render(
      <CountdownSection targetDate="2024-12-31" style="flip" />
    );
    // Flip style renders individual digit cards with shadow
    const flipCards = container.querySelectorAll('.bg-card.rounded-lg');
    expect(flipCards.length).toBeGreaterThan(0);
    expect(screen.getByText('DAYS')).toBeDefined();
    expect(screen.getByText('HOURS')).toBeDefined();
  });

  it('renders flip style with custom glowColor on cards', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));

    const { container } = render(
      <CountdownSection targetDate="2024-12-31" style="flip" glowColor="#ff0000" />
    );
    const flipCards = container.querySelectorAll('.bg-card.rounded-lg');
    // Check that the first card has custom glow shadow
    expect(flipCards.length).toBeGreaterThan(0);
    const firstCard = flipCards[0] as HTMLElement;
    expect(firstCard.style.boxShadow).toContain('#ff0000');
  });

  it('renders minimal style with large numbers and colons', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));

    const { container } = render(
      <CountdownSection targetDate="2024-12-31" style="minimal" />
    );
    // Minimal style uses large font classes
    const largeNumbers = container.querySelectorAll('.text-5xl');
    expect(largeNumbers.length).toBeGreaterThan(0);
    // Should not show unit labels in minimal
    expect(screen.queryByText('DAYS')).toBeNull();
  });

  it('renders minimal style with glowColor on last unit', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));

    const { container } = render(
      <CountdownSection targetDate="2024-12-31" style="minimal" glowColor="#00ff00" />
    );
    // The last unit (seconds) should have the custom glow color
    const numbers = container.querySelectorAll('.tabular-nums');
    const lastNumber = numbers[numbers.length - 1] as HTMLElement;
    expect(lastNumber.style.color).toBe('rgb(0, 255, 0)');
  });

  it('renders circles style with SVG progress rings', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));

    const { container } = render(
      <CountdownSection targetDate="2024-12-31" style="circles" />
    );
    // Circles style renders SVG elements
    const svgs = container.querySelectorAll('svg');
    expect(svgs.length).toBe(4); // One SVG per unit
    // Each SVG should have two circle elements (background + progress)
    const circles = container.querySelectorAll('circle');
    expect(circles.length).toBe(8); // 2 circles per unit x 4 units
    expect(screen.getByText('DAYS')).toBeDefined();
  });

  it('renders circles style with custom glowColor on progress stroke', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));

    const { container } = render(
      <CountdownSection targetDate="2024-12-31" style="circles" glowColor="#ff00ff" />
    );
    // The progress circles (every second circle) should use the custom color
    const circles = container.querySelectorAll('circle');
    // Progress circles are at indices 1, 3, 5, 7
    const progressCircle = circles[1] as SVGCircleElement;
    expect(progressCircle.getAttribute('stroke')).toBe('#ff00ff');
  });

  it('renders underline style with accent underline bars', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));

    const { container } = render(
      <CountdownSection targetDate="2024-12-31" style="underline" />
    );
    // Underline style has colored bars beneath each number
    const underlineBars = container.querySelectorAll('.h-1.rounded-full');
    expect(underlineBars.length).toBe(4); // One bar per unit
    expect(screen.getByText('DAYS')).toBeDefined();
    expect(screen.getByText('SECONDS')).toBeDefined();
  });

  it('renders underline style with custom glowColor on bars', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));

    const { container } = render(
      <CountdownSection targetDate="2024-12-31" style="underline" glowColor="#123456" />
    );
    const underlineBars = container.querySelectorAll('.h-1.rounded-full');
    const firstBar = underlineBars[0] as HTMLElement;
    expect(firstBar.style.backgroundColor).toBe('rgb(18, 52, 86)');
  });

  it('applies left alignment class', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));

    const { container } = render(
      <CountdownSection targetDate="2024-12-31" alignment="left" />
    );
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).toContain('justify-start');
  });

  it('applies right alignment class', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));

    const { container } = render(
      <CountdownSection targetDate="2024-12-31" alignment="right" />
    );
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).toContain('justify-end');
  });

  it('applies center alignment by default', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));

    const { container } = render(
      <CountdownSection targetDate="2024-12-31" />
    );
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).toContain('justify-center');
  });

  it('expired text respects alignment', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2025-06-01T00:00:00Z'));

    const { container } = render(
      <CountdownSection targetDate="2024-01-01" alignment="right" expiredText="Done!" />
    );
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).toContain('justify-end');
    expect(screen.getByText('Done!')).toBeDefined();
  });

  it('renders cards style with custom glowColor gradient', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));

    const { container } = render(
      <CountdownSection targetDate="2024-12-31" style="cards" glowColor="#abcdef" />
    );
    // Cards style uses gradient border with glowColor
    const glowElements = container.querySelectorAll('.blur-sm');
    expect(glowElements.length).toBeGreaterThan(0);
    const firstGlow = glowElements[0] as HTMLElement;
    // Browser normalizes hex to rgba in gradient
    expect(firstGlow.style.background).toContain('rgba(171, 205, 239');
  });
});
