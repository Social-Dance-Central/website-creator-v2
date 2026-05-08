import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HeroScrollIndicator } from '../HeroScrollIndicator';

vi.mock('../../../ScrollIndicator', () => ({
  ScrollIndicator: ({ targetSectionId, color }: any) => (
    <div data-testid="scroll-indicator" data-target={targetSectionId} data-color={color} />
  ),
}));

describe('HeroScrollIndicator', () => {
  it('renders ScrollIndicator when sortedSections is non-empty', () => {
    const sections = [{ id: 42 }, { id: 99 }] as any[];
    render(<HeroScrollIndicator sortedSections={sections} />);
    const indicator = screen.getByTestId('scroll-indicator');
    expect(indicator).toBeInTheDocument();
    expect(indicator).toHaveAttribute('data-target', 'section-42');
  });

  it('renders nothing when sortedSections is empty', () => {
    const { container } = render(<HeroScrollIndicator sortedSections={[]} />);
    expect(container.innerHTML).toBe('');
  });
});
