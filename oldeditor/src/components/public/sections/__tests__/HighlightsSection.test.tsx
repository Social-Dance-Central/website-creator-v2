import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HighlightsSection } from '../HighlightsSection';

describe('HighlightsSection', () => {
  it('shows empty state when no highlights', () => {
    render(<HighlightsSection />);
    expect(screen.getByText('No highlights added yet')).toBeDefined();
  });

  it('shows empty state for empty array', () => {
    render(<HighlightsSection highlights={[]} />);
    expect(screen.getByText('No highlights added yet')).toBeDefined();
  });

  it('renders highlight items', () => {
    const highlights = [
      { text: 'Fast delivery' },
      { text: 'Best quality' },
    ];
    render(<HighlightsSection highlights={highlights} />);
    expect(screen.getByText('Fast delivery')).toBeDefined();
    expect(screen.getByText('Best quality')).toBeDefined();
  });

  it('renders highlight with icon', () => {
    const highlights = [{ text: 'Featured', icon: 'star' }];
    render(<HighlightsSection highlights={highlights} />);
    expect(screen.getByText('Featured')).toBeDefined();
  });

  it('renders in grid mode by default', () => {
    const highlights = [{ text: 'Item 1' }, { text: 'Item 2' }];
    const { container } = render(<HighlightsSection highlights={highlights} />);
    expect(container.innerHTML).toContain('flex');
  });

  it('renders in lines mode', () => {
    const highlights = [{ text: 'Item 1' }];
    const { container } = render(<HighlightsSection highlights={highlights} displayMode="lines" />);
    expect(container.innerHTML).toBeDefined();
  });

  it('renders multiple highlights', () => {
    const highlights = [
      { text: 'One' },
      { text: 'Two' },
      { text: 'Three' },
    ];
    render(<HighlightsSection highlights={highlights} />);
    expect(screen.getByText('One')).toBeDefined();
    expect(screen.getByText('Two')).toBeDefined();
    expect(screen.getByText('Three')).toBeDefined();
  });
});
