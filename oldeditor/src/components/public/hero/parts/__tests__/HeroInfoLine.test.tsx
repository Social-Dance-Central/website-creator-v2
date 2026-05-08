import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HeroInfoLine } from '../HeroInfoLine';

// Mock lucide-react icons
vi.mock('lucide-react', () => ({
  Calendar: (props: any) => <span data-testid="calendar-icon" className={props.className} />,
  MapPin: (props: any) => <span data-testid="mappin-icon" className={props.className} />,
}));

const defaultProps = {
  animationStyle: 'fade',
  getAnimationSpeedClass: () => 'speed-normal',
  showLocation: true,
  showDates: true,
};

describe('HeroInfoLine', () => {
  it('renders location text with MapPin icon', () => {
    render(<HeroInfoLine {...defaultProps} locationText="New York" />);
    expect(screen.getByText('New York')).toBeInTheDocument();
    expect(screen.getByTestId('mappin-icon')).toBeInTheDocument();
  });

  it('renders dates with Calendar icon', () => {
    render(<HeroInfoLine {...defaultProps} startDate="2026-01-15" endDate="2026-01-20" />);
    expect(screen.getByTestId('calendar-icon')).toBeInTheDocument();
    expect(screen.getByText(/Jan 15, 2026/)).toBeInTheDocument();
    expect(screen.getByText(/Jan 20, 2026/)).toBeInTheDocument();
  });

  it('renders only start date when endDate is not provided', () => {
    render(<HeroInfoLine {...defaultProps} startDate="2026-03-01" />);
    expect(screen.getByText('Mar 1, 2026')).toBeInTheDocument();
  });

  it('renders only end date when startDate is not provided', () => {
    render(<HeroInfoLine {...defaultProps} endDate="2026-06-15" />);
    expect(screen.getByText('Jun 15, 2026')).toBeInTheDocument();
  });

  it('does not render location when locationText is null', () => {
    render(<HeroInfoLine {...defaultProps} locationText={null} />);
    expect(screen.queryByTestId('mappin-icon')).not.toBeInTheDocument();
  });

  it('does not render dates when both startDate and endDate are null', () => {
    render(<HeroInfoLine {...defaultProps} startDate={null} endDate={null} />);
    expect(screen.queryByTestId('calendar-icon')).not.toBeInTheDocument();
  });

  it('applies centered justification when centered is true', () => {
    const { container } = render(<HeroInfoLine {...defaultProps} centered={true} locationText="NYC" />);
    expect(container.firstChild).toHaveClass('justify-center');
  });

  it('applies start justification when centered is false', () => {
    const { container } = render(<HeroInfoLine {...defaultProps} centered={false} locationText="NYC" />);
    expect(container.firstChild).toHaveClass('justify-start');
  });

  it('hides location with sr-only when showLocation is false', () => {
    render(<HeroInfoLine {...defaultProps} locationText="Hidden Location" showLocation={false} />);
    const locationDiv = screen.getByText('Hidden Location').parentElement;
    expect(locationDiv?.className).toContain('sr-only');
  });

  it('hides dates with sr-only when showDates is false', () => {
    render(<HeroInfoLine {...defaultProps} startDate="2026-01-01" showDates={false} />);
    const datesDiv = screen.getByTestId('calendar-icon').parentElement;
    expect(datesDiv?.className).toContain('sr-only');
  });

  it('applies no animation class when animationStyle is "none"', () => {
    const { container } = render(<HeroInfoLine {...defaultProps} animationStyle="none" locationText="NYC" />);
    expect(container.firstChild).not.toHaveClass('animate-fade-in-up');
  });

  it('applies animation class when animationStyle is not "none"', () => {
    const { container } = render(<HeroInfoLine {...defaultProps} animationStyle="fade" locationText="NYC" />);
    expect(container.firstChild).toHaveClass('animate-fade-in-up');
  });

  it('renders dash separator between start and end dates', () => {
    render(<HeroInfoLine {...defaultProps} startDate="2026-01-01" endDate="2026-01-02" />);
    expect(screen.getByText(/Jan 1, 2026 - Jan 2, 2026/)).toBeInTheDocument();
  });

  it('handles invalid date gracefully (formatDate returns empty string)', () => {
    render(<HeroInfoLine {...defaultProps} startDate="invalid-date" />);
    // formatDate should catch the error and return empty string
    expect(screen.getByTestId('calendar-icon')).toBeInTheDocument();
  });
});
