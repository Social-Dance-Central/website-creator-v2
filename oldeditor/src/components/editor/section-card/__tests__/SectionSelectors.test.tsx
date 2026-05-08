import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Section } from '@/types/page';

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
    SelectValue: ({ children, placeholder }: any) => <span>{children || placeholder}</span>,
    SelectGroup: ({ children, onValueChange, currentValue }: any) => (
      <div>
        {React.Children.map(children, (child: any) => {
          if (!child) return null;
          return React.cloneElement(child, { onValueChange, currentValue });
        })}
      </div>
    ),
    SelectLabel: ({ children }: any) => <div>{children}</div>,
  };
});

import { SectionSelectors } from '../SectionSelectors';

const createMockSection = (overrides: Partial<Section> = {}): Section => ({
  id: 1,
  type: 'about',
  label: 'Test Section',
  layout: 'card',
  show: true,
  content: {},
  navigation_mode: 'menu',
  sort_order: 0,
  ...overrides,
});

describe('SectionSelectors', () => {
  it('renders Type and Layout labels', () => {
    render(
      <SectionSelectors
        section={createMockSection()}
        index={0}
        updateSection={vi.fn()}
      />
    );
    expect(screen.getByText('Type')).toBeInTheDocument();
    expect(screen.getByText('Layout')).toBeInTheDocument();
  });

  it('renders type selector with current section type', () => {
    render(
      <SectionSelectors
        section={createMockSection({ type: 'gallery' })}
        index={0}
        updateSection={vi.fn()}
      />
    );
    const comboboxes = screen.getAllByRole('combobox');
    expect(comboboxes.length).toBeGreaterThanOrEqual(2);
  });

  it('renders layout selector with current layout', () => {
    render(
      <SectionSelectors
        section={createMockSection({ layout: 'full-width' })}
        index={0}
        updateSection={vi.fn()}
      />
    );
    const fullWidthElements = screen.getAllByText(/Full Width/);
    expect(fullWidthElements.length).toBeGreaterThan(0);
  });

  it('displays "Card" for card layout', () => {
    render(
      <SectionSelectors
        section={createMockSection({ layout: 'card' })}
        index={0}
        updateSection={vi.fn()}
      />
    );
    const cardElements = screen.getAllByText(/^Card$/);
    expect(cardElements.length).toBeGreaterThan(0);
  });

  it('displays "Half Card" for card-half layout', () => {
    render(
      <SectionSelectors
        section={createMockSection({ layout: 'card-half' })}
        index={0}
        updateSection={vi.fn()}
      />
    );
    const halfCardElements = screen.getAllByText(/Half Card/);
    expect(halfCardElements.length).toBeGreaterThan(0);
  });

  it('calls updateSection when type select value changes (line 43)', async () => {
    const updateSection = vi.fn();
    render(
      <SectionSelectors
        section={createMockSection({ type: 'about' })}
        index={2}
        updateSection={updateSection}
      />
    );
    // Click a different type option - "Gallery" is in the media group
    // Use exact match: /Gallery/i would also match "Enhanced Gallery"
    const galleryOption = screen.getByRole('option', { name: 'Gallery' });
    await userEvent.click(galleryOption);
    expect(updateSection).toHaveBeenCalledWith(2, 'type', 'gallery');
  });

  it('calls updateSection when layout select value changes (line 115)', async () => {
    const updateSection = vi.fn();
    render(
      <SectionSelectors
        section={createMockSection({ type: 'about', layout: 'card' })}
        index={1}
        updateSection={updateSection}
      />
    );
    // Click Full Width layout option
    const fullWidthOption = screen.getByRole('option', { name: 'Full Width' });
    await userEvent.click(fullWidthOption);
    expect(updateSection).toHaveBeenCalledWith(1, 'layout', 'full-width');
  });

  it('shows Borderless toggle for card layout and toggles to borderless', async () => {
    const updateSection = vi.fn();
    render(
      <SectionSelectors
        section={createMockSection({ layout: 'card', card_style: 'default' })}
        index={0}
        updateSection={updateSection}
      />
    );
    expect(screen.getByText('Borderless')).toBeInTheDocument();
    const toggle = screen.getByRole('switch');
    await userEvent.click(toggle);
    expect(updateSection).toHaveBeenCalledWith(0, 'card_style', 'borderless');
  });

  it('shows Borderless toggle for card-half layout and toggles to default', async () => {
    const updateSection = vi.fn();
    render(
      <SectionSelectors
        section={createMockSection({ layout: 'card-half', card_style: 'borderless' })}
        index={1}
        updateSection={updateSection}
      />
    );
    expect(screen.getByText('Borderless')).toBeInTheDocument();
    const toggle = screen.getByRole('switch');
    await userEvent.click(toggle);
    expect(updateSection).toHaveBeenCalledWith(1, 'card_style', 'default');
  });

  it('does not show Borderless toggle for full-width layout', () => {
    render(
      <SectionSelectors
        section={createMockSection({ layout: 'full-width' })}
        index={0}
        updateSection={vi.fn()}
      />
    );
    expect(screen.queryByText('Borderless')).not.toBeInTheDocument();
  });
});
