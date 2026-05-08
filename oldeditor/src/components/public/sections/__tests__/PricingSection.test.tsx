import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PricingSection } from '../PricingSection';

const mockOpen = vi.fn();

const makeTier = (overrides = {}) => ({
  name: 'Basic',
  price: 29,
  currency: '$',
  period: 'month',
  features: ['Feature A'],
  ctaLabel: 'Get Started',
  ctaTarget: 'https://example.com',
  highlighted: false,
  ...overrides,
});

describe('PricingSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.open = mockOpen;
  });

  it('shows "No pricing tiers added yet" when empty', () => {
    render(<PricingSection tiers={[]} />);
    expect(screen.getByText('No pricing tiers added yet')).toBeInTheDocument();
  });

  it('renders tier names', () => {
    const tiers = [
      makeTier({ name: 'Starter' }),
      makeTier({ name: 'Pro' }),
    ];
    render(<PricingSection tiers={tiers} />);
    expect(screen.getByText('Starter')).toBeInTheDocument();
    expect(screen.getByText('Pro')).toBeInTheDocument();
  });

  it('renders tier prices with currency', () => {
    const tiers = [makeTier({ price: 99, currency: '\u20AC' })];
    render(<PricingSection tiers={tiers} />);
    expect(screen.getByText('\u20AC99')).toBeInTheDocument();
  });

  it('renders period labels (/month, /year, /event)', () => {
    const tiers = [
      makeTier({ name: 'Monthly', period: 'month' }),
      makeTier({ name: 'Yearly', period: 'year' }),
      makeTier({ name: 'Per Event', period: 'event' }),
    ];
    render(<PricingSection tiers={tiers} />);
    expect(screen.getByText('/month')).toBeInTheDocument();
    expect(screen.getByText('/year')).toBeInTheDocument();
    expect(screen.getByText('/event')).toBeInTheDocument();
  });

  it('renders features with check icons', () => {
    const tiers = [makeTier({ features: ['Unlimited access', 'Priority support'] })];
    const { container } = render(<PricingSection tiers={tiers} />);
    expect(screen.getByText('Unlimited access')).toBeInTheDocument();
    expect(screen.getByText('Priority support')).toBeInTheDocument();
    // Check icons rendered as SVGs
    const checkIcons = container.querySelectorAll('svg.lucide-check');
    expect(checkIcons.length).toBe(2);
  });

  it('renders CTA buttons', () => {
    const tiers = [makeTier({ ctaLabel: 'Sign Up Now' })];
    render(<PricingSection tiers={tiers} />);
    expect(screen.getByRole('button', { name: 'Sign Up Now' })).toBeInTheDocument();
  });

  it('highlighted tier has "Most Popular" badge', () => {
    const tiers = [makeTier({ highlighted: true })];
    render(<PricingSection tiers={tiers} />);
    expect(screen.getByText('Most Popular')).toBeInTheDocument();
  });

  it('calls window.open when CTA button clicked', async () => {
    const user = userEvent.setup();
    const tiers = [makeTier({ ctaTarget: 'https://buy.example.com', ctaLabel: 'Buy' })];
    render(<PricingSection tiers={tiers} />);

    await user.click(screen.getByRole('button', { name: 'Buy' }));
    expect(mockOpen).toHaveBeenCalledWith('https://buy.example.com', '_blank');
  });

  it('normalizes URL without protocol', async () => {
    const user = userEvent.setup();
    const tiers = [makeTier({ ctaTarget: 'example.com', ctaLabel: 'Visit' })];
    render(<PricingSection tiers={tiers} />);

    await user.click(screen.getByRole('button', { name: 'Visit' }));
    expect(mockOpen).toHaveBeenCalledWith('https://example.com', '_blank');
  });

  it('single tier uses max-w-md layout', () => {
    const tiers = [makeTier()];
    const { container } = render(<PricingSection tiers={tiers} />);
    const grid = container.firstElementChild as HTMLElement;
    expect(grid.className).toContain('max-w-md');
  });

  it('renders empty period label for unknown period', () => {
    const tiers = [makeTier({ period: 'lifetime' })];
    render(<PricingSection tiers={tiers} />);
    // The period label should not contain /month, /year, or /event
    expect(screen.queryByText('/month')).not.toBeInTheDocument();
    expect(screen.queryByText('/year')).not.toBeInTheDocument();
    expect(screen.queryByText('/event')).not.toBeInTheDocument();
  });

  it('two tiers uses max-w-3xl layout', () => {
    const tiers = [makeTier({ name: 'A' }), makeTier({ name: 'B' })];
    const { container } = render(<PricingSection tiers={tiers} />);
    const grid = container.firstElementChild as HTMLElement;
    expect(grid.className).toContain('max-w-3xl');
    expect(grid.className).toContain('md:grid-cols-2');
  });

  it('three or more tiers uses lg:grid-cols-3 layout', () => {
    const tiers = [makeTier({ name: 'A' }), makeTier({ name: 'B' }), makeTier({ name: 'C' })];
    const { container } = render(<PricingSection tiers={tiers} />);
    const grid = container.firstElementChild as HTMLElement;
    expect(grid.className).toContain('lg:grid-cols-3');
  });

  it('does not call window.open when ctaTarget is empty', async () => {
    const user = userEvent.setup();
    const tiers = [makeTier({ ctaTarget: undefined, ctaLabel: 'No Link' })];
    render(<PricingSection tiers={tiers} />);

    await user.click(screen.getByRole('button', { name: 'No Link' }));
    expect(mockOpen).not.toHaveBeenCalled();
  });
});
