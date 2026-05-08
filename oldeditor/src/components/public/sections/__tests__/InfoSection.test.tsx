import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { InfoSection } from '../InfoSection';

describe('InfoSection', () => {
  it('shows empty state when no items', () => {
    render(<InfoSection />);
    expect(screen.getByText('No information items added yet')).toBeDefined();
  });

  it('shows empty state for empty array', () => {
    render(<InfoSection items={[]} />);
    expect(screen.getByText('No information items added yet')).toBeDefined();
  });

  it('renders FAQ titles', () => {
    const items = [
      { title: 'What is this?', content: 'An answer' },
      { title: 'How does it work?', content: 'Like this' },
    ];
    render(<InfoSection items={items} />);
    expect(screen.getByText('What is this?')).toBeDefined();
    expect(screen.getByText('How does it work?')).toBeDefined();
  });

  it('renders as accordion', () => {
    const items = [{ title: 'Q1', content: 'A1' }];
    const { container } = render(<InfoSection items={items} />);
    // Radix accordion renders trigger buttons
    const triggers = container.querySelectorAll('[data-state]');
    expect(triggers.length).toBeGreaterThan(0);
  });

  it('renders multiple FAQ items', () => {
    const items = [
      { title: 'First', content: 'Answer 1' },
      { title: 'Second', content: 'Answer 2' },
      { title: 'Third', content: 'Answer 3' },
    ];
    render(<InfoSection items={items} />);
    expect(screen.getByText('First')).toBeDefined();
    expect(screen.getByText('Third')).toBeDefined();
  });
});
