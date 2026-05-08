import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Mock Radix Select with native HTML elements for jsdom compatibility
vi.mock('@/components/ui/select', async () => {
  const React = await import('react');
  return {
    Select: ({ value, onValueChange, children }: any) => (
      <div data-testid="select-root" data-value={value}>
        {React.Children.map(children, (child: any) => {
          if (!child) return null;
          if (child.type?.displayName === 'MockSelectContent')
            return React.cloneElement(child, { onValueChange, currentValue: value });
          if (child.type?.displayName === 'MockSelectTrigger')
            return React.cloneElement(child, { currentValue: value });
          return child;
        })}
      </div>
    ),
    SelectTrigger: Object.assign(
      ({ children, currentValue: _currentValue, ...props }: any) => (
        <button role="combobox" aria-expanded="false" {...props}>{children}</button>
      ),
      { displayName: 'MockSelectTrigger' }
    ),
    SelectContent: Object.assign(
      ({ children, onValueChange, currentValue }: any) => (
        <div role="listbox">
          {React.Children.map(children, (child: any) => {
            if (!child) return null;
            return React.cloneElement(child, { onValueChange, currentValue });
          })}
        </div>
      ),
      { displayName: 'MockSelectContent' }
    ),
    SelectItem: ({ value, children, onValueChange, currentValue }: any) => (
      <div
        role="option"
        aria-selected={currentValue === value}
        onClick={() => onValueChange?.(value)}
        data-value={value}
      >
        {children}
      </div>
    ),
    SelectValue: ({ placeholder }: any) => <span>{placeholder}</span>,
  };
});

// Mock RichTextEditor - it's used for feature editing
vi.mock('../../RichTextEditor', () => ({
  RichTextEditor: ({ content, onChange, placeholder }: any) => (
    <input
      data-testid="rich-text-editor"
      value={content}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
    />
  ),
}));

import { PricingEditor } from '../PricingEditor';

describe('PricingEditor', () => {
  const defaultTiers = [
    {
      name: 'Basic',
      price: 10,
      currency: '$',
      period: 'month',
      features: ['Feature A', 'Feature B'],
      ctaLabel: 'Sign Up',
      ctaTarget: 'https://example.com',
      highlighted: false,
    },
  ];

  const defaultProps = {
    tiers: defaultTiers,
    onChange: vi.fn(),
  };

  it('renders tier heading', () => {
    render(<PricingEditor {...defaultProps} />);
    expect(screen.getByText('Tier 1')).toBeDefined();
  });

  it('renders plan name input', () => {
    render(<PricingEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('Basic')).toBeDefined();
  });

  it('renders CTA label input', () => {
    render(<PricingEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('Sign Up')).toBeDefined();
  });

  it('renders CTA target input', () => {
    render(<PricingEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('https://example.com')).toBeDefined();
  });

  it('renders add pricing tier button', () => {
    render(<PricingEditor {...defaultProps} />);
    expect(screen.getByText('Add Pricing Tier')).toBeDefined();
  });

  it('calls onChange when add tier is clicked', async () => {
    const onChange = vi.fn();
    render(<PricingEditor tiers={[]} onChange={onChange} />);
    await userEvent.click(screen.getByText('Add Pricing Tier'));
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({
        name: 'New Plan',
        price: 0,
        currency: '$',
        period: 'one-time',
        ctaLabel: 'Get Started',
      }),
    ]);
  });

  it('renders feature labels', () => {
    render(<PricingEditor {...defaultProps} />);
    expect(screen.getByText('Feature 1')).toBeDefined();
    expect(screen.getByText('Feature 2')).toBeDefined();
  });

  it('renders add feature button', () => {
    render(<PricingEditor {...defaultProps} />);
    expect(screen.getByText('Add Feature')).toBeDefined();
  });

  it('renders featured toggle', () => {
    render(<PricingEditor {...defaultProps} />);
    expect(screen.getByText('Featured')).toBeDefined();
  });

  it('renders with empty tiers', () => {
    render(<PricingEditor tiers={[]} onChange={vi.fn()} />);
    expect(screen.getByText('Add Pricing Tier')).toBeDefined();
    expect(screen.queryByText('Tier 1')).toBeNull();
  });

  it('updates plan name on input change', () => {
    const onChange = vi.fn();
    render(<PricingEditor tiers={defaultTiers} onChange={onChange} />);
    fireEvent.change(screen.getByDisplayValue('Basic'), { target: { value: 'Premium' } });
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ name: 'Premium' })]);
  });

  it('updates price on input change', () => {
    const onChange = vi.fn();
    render(<PricingEditor tiers={defaultTiers} onChange={onChange} />);
    fireEvent.change(screen.getByDisplayValue('10'), { target: { value: '25' } });
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ price: 25 })]);
  });

  it('updates CTA label on input change', () => {
    const onChange = vi.fn();
    render(<PricingEditor tiers={defaultTiers} onChange={onChange} />);
    fireEvent.change(screen.getByDisplayValue('Sign Up'), { target: { value: 'Buy Now' } });
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ ctaLabel: 'Buy Now' })]);
  });

  it('updates CTA target on input change', () => {
    const onChange = vi.fn();
    render(<PricingEditor tiers={defaultTiers} onChange={onChange} />);
    fireEvent.change(screen.getByDisplayValue('https://example.com'), { target: { value: 'https://pay.com' } });
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ ctaTarget: 'https://pay.com' })]);
  });

  it('removes a tier on delete button click', () => {
    const onChange = vi.fn();
    const twoTiers = [
      { ...defaultTiers[0] },
      { ...defaultTiers[0], name: 'Pro' },
    ];
    render(<PricingEditor tiers={twoTiers} onChange={onChange} />);
    const deleteButtons = screen.getAllByRole('button').filter(btn =>
      btn.classList.contains('text-destructive')
    );
    fireEvent.click(deleteButtons[0]);
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ name: 'Pro' })]);
  });

  it('adds a feature on Add Feature click', () => {
    const onChange = vi.fn();
    render(<PricingEditor tiers={defaultTiers} onChange={onChange} />);
    fireEvent.click(screen.getByText('Add Feature'));
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ features: ['Feature A', 'Feature B', ''] }),
    ]);
  });

  it('removes a feature on X button click', () => {
    const onChange = vi.fn();
    const freshTiers = [{ ...defaultTiers[0], features: ['Feature A', 'Feature B'] }];
    render(<PricingEditor tiers={freshTiers} onChange={onChange} />);
    const removeButtons = screen.getAllByRole('button').filter(btn =>
      btn.classList.contains('h-6')
    );
    fireEvent.click(removeButtons[0]);
    expect(onChange).toHaveBeenCalled();
    const newFeatures = onChange.mock.calls[0][0][0].features;
    expect(newFeatures).toHaveLength(1);
    expect(newFeatures[0]).toBe('Feature B');
  });

  it('updates a feature via RichTextEditor', () => {
    const onChange = vi.fn();
    const freshTiers = [{ ...defaultTiers[0], features: ['Feature A', 'Feature B'] }];
    render(<PricingEditor tiers={freshTiers} onChange={onChange} />);
    const editors = screen.getAllByTestId('rich-text-editor');
    fireEvent.change(editors[0], { target: { value: 'Updated Feature' } });
    expect(onChange).toHaveBeenCalled();
    const newFeatures = onChange.mock.calls[0][0][0].features;
    expect(newFeatures[0]).toBe('Updated Feature');
  });

  it('renders multiple tiers with correct numbering', () => {
    const twoTiers = [
      { ...defaultTiers[0], name: 'Basic' },
      { ...defaultTiers[0], name: 'Pro' },
    ];
    render(<PricingEditor tiers={twoTiers} onChange={vi.fn()} />);
    expect(screen.getByText('Tier 1')).toBeDefined();
    expect(screen.getByText('Tier 2')).toBeDefined();
  });

  it('handles undefined tiers prop', () => {
    render(<PricingEditor onChange={vi.fn()} />);
    expect(screen.getByText('Add Pricing Tier')).toBeDefined();
  });

  it('toggles highlighted switch on a tier', () => {
    const onChange = vi.fn();
    render(<PricingEditor tiers={defaultTiers} onChange={onChange} />);
    const switchEl = screen.getByRole('switch');
    fireEvent.click(switchEl);
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ highlighted: true }),
    ]);
  });

  it('updates currency via select (line 109)', () => {
    const onChange = vi.fn();
    render(<PricingEditor tiers={defaultTiers} onChange={onChange} />);
    // Click the Euro option
    const euroOption = screen.getByRole('option', { name: /€/ });
    fireEvent.click(euroOption);
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ currency: '€' })]);
  });

  it('updates billing period via select (line 132)', () => {
    const onChange = vi.fn();
    render(<PricingEditor tiers={defaultTiers} onChange={onChange} />);
    // Click the "Per Year" option
    const yearOption = screen.getByRole('option', { name: /Per Year/ });
    fireEvent.click(yearOption);
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ period: 'year' })]);
  });

  // --- Coverage: addFeature with empty features array (line 56) ---
  it('adds a feature to a tier with empty features array', () => {
    const onChange = vi.fn();
    const tiersWithEmptyFeatures = [
      {
        name: 'Basic',
        price: 10,
        currency: '$',
        period: 'month',
        features: [],
        ctaLabel: 'Sign Up',
        highlighted: false,
      },
    ];
    render(<PricingEditor tiers={tiersWithEmptyFeatures} onChange={onChange} />);
    fireEvent.click(screen.getByText('Add Feature'));
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ features: [''] }),
    ]);
  });

  // --- Coverage: tier with features rendering RichTextEditor and remove buttons (lines 123-189) ---
  it('renders feature RichTextEditors and remove buttons for each feature', () => {
    const tiersWithFeatures = [
      {
        name: 'Pro',
        price: 30,
        currency: '$',
        period: 'month',
        features: ['Unlimited access', 'Priority support', 'Custom themes'],
        ctaLabel: 'Get Pro',
        highlighted: true,
      },
    ];
    render(<PricingEditor tiers={tiersWithFeatures} onChange={vi.fn()} />);
    // Should show labels for all 3 features
    expect(screen.getByText('Feature 1')).toBeDefined();
    expect(screen.getByText('Feature 2')).toBeDefined();
    expect(screen.getByText('Feature 3')).toBeDefined();
    // RichTextEditors for each feature
    const editors = screen.getAllByTestId('rich-text-editor');
    expect(editors.length).toBe(3);
    expect((editors[0] as HTMLInputElement).value).toBe('Unlimited access');
    expect((editors[1] as HTMLInputElement).value).toBe('Priority support');
    expect((editors[2] as HTMLInputElement).value).toBe('Custom themes');
  });

  // --- Coverage: removeFeature on middle feature ---
  it('removes the middle feature when its X button is clicked', () => {
    const onChange = vi.fn();
    const tiersWithFeatures = [
      {
        name: 'Pro',
        price: 30,
        currency: '$',
        period: 'month',
        features: ['First', 'Second', 'Third'],
        ctaLabel: 'Get Pro',
        highlighted: false,
      },
    ];
    render(<PricingEditor tiers={tiersWithFeatures} onChange={onChange} />);
    // Find the X buttons (h-6 class) for features
    const removeButtons = screen.getAllByRole('button').filter(btn =>
      btn.classList.contains('h-6')
    );
    expect(removeButtons.length).toBe(3);
    // Remove the second feature
    fireEvent.click(removeButtons[1]);
    expect(onChange).toHaveBeenCalled();
    const newFeatures = onChange.mock.calls[0][0][0].features;
    expect(newFeatures).toEqual(['First', 'Third']);
  });

  // --- Coverage: ctaTarget empty/undefined rendering (line 189) ---
  it('renders empty ctaTarget input when ctaTarget is undefined', () => {
    const tiersNoTarget = [
      {
        name: 'Basic',
        price: 10,
        currency: '$',
        period: 'month',
        features: ['Feature A'],
        ctaLabel: 'Sign Up',
        highlighted: false,
      },
    ];
    render(<PricingEditor tiers={tiersNoTarget} onChange={vi.fn()} />);
    const linkInput = screen.getByPlaceholderText('https://...');
    expect((linkInput as HTMLInputElement).value).toBe('');
  });
});
