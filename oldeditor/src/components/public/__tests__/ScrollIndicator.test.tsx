import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ScrollIndicator } from '../ScrollIndicator';

// Mock lucide-react
vi.mock('lucide-react', () => ({
  ChevronDown: (props: any) => <span data-testid="chevron-down" style={props.style} className={props.className} />,
}));

describe('ScrollIndicator', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders with default white color', () => {
    render(<ScrollIndicator />);
    const icon = screen.getByTestId('chevron-down');
    expect(icon).toBeInTheDocument();
    // JSDOM converts hex to rgb
    expect(icon.style.color).toBe('rgb(255, 255, 255)');
  });

  it('renders with custom color', () => {
    render(<ScrollIndicator color="red" />);
    const icon = screen.getByTestId('chevron-down');
    expect(icon.style.color).toBe('red');
  });

  it('scrolls to target element when targetSectionId is provided and element exists', () => {
    const targetEl = document.createElement('div');
    targetEl.id = 'my-section';
    targetEl.scrollIntoView = vi.fn();
    document.body.appendChild(targetEl);

    render(<ScrollIndicator targetSectionId="my-section" />);
    const container = screen.getByTestId('chevron-down').parentElement!;
    fireEvent.click(container);

    expect(targetEl.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });

    document.body.removeChild(targetEl);
  });

  it('does not throw when targetSectionId is provided but element is not found', () => {
    render(<ScrollIndicator targetSectionId="nonexistent-section" />);
    const container = screen.getByTestId('chevron-down').parentElement!;
    expect(() => fireEvent.click(container)).not.toThrow();
  });

  it('calls window.scrollBy when no targetSectionId is provided', () => {
    const scrollBySpy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    Object.defineProperty(window, 'innerHeight', { value: 800, writable: true });

    render(<ScrollIndicator />);
    const container = screen.getByTestId('chevron-down').parentElement!;
    fireEvent.click(container);

    expect(scrollBySpy).toHaveBeenCalledWith({ top: 800, behavior: 'smooth' });

    scrollBySpy.mockRestore();
  });
});
