import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

// Mock Radix Select with native HTML elements for jsdom compatibility
vi.mock('@/components/ui/select', async () => {
  const React = await import('react');
  return {
    Select: ({ value, onValueChange, children }: any) => (
      <div data-testid="select-root" data-value={value}>
        {React.Children.map(children, (child: any) => {
          if (!child) return null;
          if (child.type?.displayName === 'MockSelectContent') {
            return React.cloneElement(child, { onValueChange, currentValue: value });
          }
          return child;
        })}
      </div>
    ),
    SelectTrigger: ({ children }: any) => <button role="combobox">{children}</button>,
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

import { TypographyEditor } from '../TypographyEditor';

const makePage = (overrides = {}) => ({
  id: 'page-1',
  owner_id: 'user-1',
  title: 'Test Page',
  ...overrides,
});

describe('TypographyEditor', () => {
  it('renders Typography Settings heading', () => {
    render(<TypographyEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Typography Settings')).toBeDefined();
  });

  it('renders Heading Font label', () => {
    render(<TypographyEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Heading Font')).toBeDefined();
  });

  it('renders Body Font label', () => {
    render(<TypographyEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Body Font')).toBeDefined();
  });

  it('renders Typography Preview section', () => {
    render(<TypographyEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Typography Preview')).toBeDefined();
    expect(screen.getByText('Heading Example')).toBeDefined();
    expect(screen.getByText('Subheading Example')).toBeDefined();
  });

  it('renders font pairing suggestions', () => {
    render(<TypographyEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Popular Pairings')).toBeDefined();
    expect(screen.getByText(/Outfit \+ Inter/)).toBeDefined();
  });

  it('uses default heading font (Outfit) when not set', () => {
    render(<TypographyEditor page={makePage()} setPage={vi.fn()} />);
    const headingPreview = screen.getByText('Heading Example');
    expect(headingPreview.style.fontFamily).toContain('Outfit');
  });

  it('uses default body font (Inter) when not set', () => {
    render(<TypographyEditor page={makePage()} setPage={vi.fn()} />);
    const bodyPreview = screen.getByText(/body text will appear/);
    expect(bodyPreview.style.fontFamily).toContain('Inter');
  });

  it('applies custom heading font to preview', () => {
    render(
      <TypographyEditor
        page={makePage({ font_heading: 'Bebas Neue' })}
        setPage={vi.fn()}
      />
    );
    const headingPreview = screen.getByText('Heading Example');
    expect(headingPreview.style.fontFamily).toContain('Bebas Neue');
  });

  it('applies custom body font to preview', () => {
    render(
      <TypographyEditor
        page={makePage({ font_body: 'Open Sans' })}
        setPage={vi.fn()}
      />
    );
    const bodyPreview = screen.getByText(/body text will appear/);
    expect(bodyPreview.style.fontFamily).toContain('Open Sans');
  });

  it('renders description text for heading font', () => {
    render(<TypographyEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText(/Used for titles, section headers/)).toBeDefined();
  });

  it('renders description text for body font', () => {
    render(<TypographyEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText(/Used for paragraphs, descriptions/)).toBeDefined();
  });

  it('renders secondary text preview', () => {
    render(<TypographyEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText(/Secondary text uses the same font/)).toBeDefined();
  });

  it('calls setPage with font_heading when heading font is changed', () => {
    const setPage = vi.fn();
    render(<TypographyEditor page={makePage()} setPage={setPage} />);

    // Click on a different heading font option
    const poppinsOption = screen.getByRole('option', { name: /Poppins/i });
    fireEvent.click(poppinsOption);

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ font_heading: 'Poppins' })
    );
  });

  it('calls setPage with font_body when body font is changed', () => {
    const setPage = vi.fn();
    render(<TypographyEditor page={makePage()} setPage={setPage} />);

    // Click on a different body font option
    const latoOption = screen.getByRole('option', { name: /Lato/i });
    fireEvent.click(latoOption);

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ font_body: 'Lato' })
    );
  });

  it('calls setPage when selecting Bebas Neue heading font', () => {
    const setPage = vi.fn();
    render(<TypographyEditor page={makePage()} setPage={setPage} />);

    const bebasOption = screen.getByRole('option', { name: /Bebas Neue/i });
    fireEvent.click(bebasOption);

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ font_heading: 'Bebas Neue' })
    );
  });
});
