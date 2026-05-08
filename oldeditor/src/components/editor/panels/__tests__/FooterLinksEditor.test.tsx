import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Mock Radix Select for jsdom compatibility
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
    SelectItem: ({ value, children, onValueChange, currentValue, disabled }: any) => (
      <div
        role="option"
        aria-selected={currentValue === value}
        onClick={() => !disabled && onValueChange?.(value)}
        data-value={value}
      >
        {children}
      </div>
    ),
    SelectValue: ({ placeholder }: any) => <span>{placeholder}</span>,
  };
});

import { FooterLinksEditor } from '../FooterLinksEditor';

describe('FooterLinksEditor', () => {
  const _defaultSections = [
    {
      id: 1,
      type: 'about',
      label: 'Terms Page',
      show: true,
      sort_order: 1,
      layout: 'card' as const,
      content: {},
      navigation_mode: 'page' as const,
      page_slug: 'terms',
    },
  ];

  it('renders heading label', () => {
    render(<FooterLinksEditor footerLinks={[]} sections={[]} onChange={vi.fn()} />);
    expect(screen.getByText('Footer Links')).toBeDefined();
  });

  it('renders description text', () => {
    render(<FooterLinksEditor footerLinks={[]} sections={[]} onChange={vi.fn()} />);
    expect(screen.getByText(/Terms & Conditions/)).toBeDefined();
  });

  it('renders empty state message', () => {
    render(<FooterLinksEditor footerLinks={[]} sections={[]} onChange={vi.fn()} />);
    expect(screen.getByText('No footer links added yet')).toBeDefined();
  });

  it('renders Add Link button', () => {
    render(<FooterLinksEditor footerLinks={[]} sections={[]} onChange={vi.fn()} />);
    expect(screen.getByText('Add Link')).toBeDefined();
  });

  it('calls onChange when Add Link is clicked', async () => {
    const onChange = vi.fn();
    render(<FooterLinksEditor footerLinks={[]} sections={[]} onChange={onChange} />);
    await userEvent.click(screen.getByText('Add Link'));
    expect(onChange).toHaveBeenCalledWith([
      { label: '', type: 'url', target: '' },
    ]);
  });

  it('renders link label input', () => {
    const links = [{ label: 'Privacy Policy', type: 'url' as const, target: 'https://example.com/privacy' }];
    render(<FooterLinksEditor footerLinks={links} sections={[]} onChange={vi.fn()} />);
    expect(screen.getByDisplayValue('Privacy Policy')).toBeDefined();
  });

  it('renders link target input for url type', () => {
    const links = [{ label: 'Terms', type: 'url' as const, target: 'https://example.com/terms' }];
    render(<FooterLinksEditor footerLinks={links} sections={[]} onChange={vi.fn()} />);
    expect(screen.getByDisplayValue('https://example.com/terms')).toBeDefined();
  });

  it('calls onChange when label is typed', async () => {
    const onChange = vi.fn();
    const links = [{ label: 'Terms', type: 'url' as const, target: '' }];
    render(<FooterLinksEditor footerLinks={links} sections={[]} onChange={onChange} />);
    const input = screen.getByDisplayValue('Terms');
    await userEvent.type(input, '!');
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ label: 'Terms!' }),
    ]);
  });

  it('calls onChange when remove is clicked', async () => {
    const onChange = vi.fn();
    const links = [
      { label: 'A', type: 'url' as const, target: '' },
      { label: 'B', type: 'url' as const, target: '' },
    ];
    render(<FooterLinksEditor footerLinks={links} sections={[]} onChange={onChange} />);
    const removeButtons = screen.getAllByRole('button').filter(
      (btn) => btn.className.includes('destructive')
    );
    await userEvent.click(removeButtons[0]);
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ label: 'B' }),
    ]);
  });

  it('does not show empty state when links exist', () => {
    const links = [{ label: 'FAQ', type: 'url' as const, target: '' }];
    render(<FooterLinksEditor footerLinks={links} sections={[]} onChange={vi.fn()} />);
    expect(screen.queryByText('No footer links added yet')).toBeNull();
  });

  it('renders Link 1 heading', () => {
    const links = [{ label: '', type: 'url' as const, target: '' }];
    render(<FooterLinksEditor footerLinks={links} sections={[]} onChange={vi.fn()} />);
    expect(screen.getByText('Link 1')).toBeDefined();
  });

  it('shows warning when internal type has no pages', () => {
    const links = [{ label: 'FAQ', type: 'internal' as const, target: '' }];
    render(<FooterLinksEditor footerLinks={links} sections={[]} onChange={vi.fn()} />);
    expect(screen.getByText(/Separate Page/)).toBeDefined();
  });

  it('adds to existing links', async () => {
    const onChange = vi.fn();
    const links = [{ label: 'Existing', type: 'url' as const, target: '' }];
    render(<FooterLinksEditor footerLinks={links} sections={[]} onChange={onChange} />);
    await userEvent.click(screen.getByText('Add Link'));
    expect(onChange).toHaveBeenCalledWith([
      { label: 'Existing', type: 'url', target: '' },
      { label: '', type: 'url', target: '' },
    ]);
  });

  it('calls onChange when URL target input is typed (updateLink target)', async () => {
    const onChange = vi.fn();
    const links = [{ label: 'Terms', type: 'url' as const, target: '' }];
    render(<FooterLinksEditor footerLinks={links} sections={[]} onChange={onChange} />);
    const targetInput = screen.getByPlaceholderText('https://example.com/terms');
    await userEvent.type(targetInput, 'x');
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ target: 'x' }),
    ]);
  });

  it('calls onChange when link type is changed to internal and resets target (line 36)', () => {
    const onChange = vi.fn();
    const links = [{ label: 'FAQ', type: 'url' as const, target: 'https://old.com' }];
    const sections = [
      {
        id: 1,
        type: 'about',
        label: 'Terms Page',
        show: true,
        sort_order: 1,
        layout: 'card' as const,
        content: {},
        navigation_mode: 'page' as const,
        page_slug: 'terms',
      },
    ];
    render(<FooterLinksEditor footerLinks={links} sections={sections} onChange={onChange} />);

    // Click "Internal Page" option to switch type from "url" to "internal"
    const internalOption = screen.getByRole('option', { name: /Internal Page/ });
    fireEvent.click(internalOption);
    // updateLink should set type="internal" AND reset target="" (line 36)
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ type: 'internal', target: '' }),
    ]);
  });

  it('renders internal page select and calls onChange when page is selected (line 122)', () => {
    const onChange = vi.fn();
    const links = [{ label: 'FAQ', type: 'internal' as const, target: '' }];
    const sections = [
      {
        id: 1,
        type: 'about',
        label: 'Terms Page',
        show: true,
        sort_order: 1,
        layout: 'card' as const,
        content: {},
        navigation_mode: 'page' as const,
        page_slug: 'terms',
      },
    ];
    render(<FooterLinksEditor footerLinks={links} sections={sections} onChange={onChange} />);
    // With internal type, the page sections should be listed as options
    const termsOption = screen.getByRole('option', { name: /Terms Page/ });
    fireEvent.click(termsOption);
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ target: 'terms' }),
    ]);
  });

  it('shows "No pages available" when internal type has no page sections', () => {
    const links = [{ label: 'FAQ', type: 'internal' as const, target: '' }];
    render(<FooterLinksEditor footerLinks={links} sections={[]} onChange={vi.fn()} />);
    // The warning message about Separate Page should show
    expect(screen.getByText(/Separate Page/)).toBeDefined();
  });

  it('includes hidden+page sections as internal link targets', () => {
    const onChange = vi.fn();
    const links = [{ label: 'Secret', type: 'internal' as const, target: '' }];
    const sections = [
      {
        id: 1,
        type: 'about',
        label: 'Terms Page',
        show: true,
        sort_order: 1,
        layout: 'card' as const,
        content: {},
        navigation_mode: 'page' as const,
        page_slug: 'terms',
      },
      {
        id: 2,
        type: 'form',
        label: 'Hidden Form',
        show: true,
        sort_order: 2,
        layout: 'card' as const,
        content: {},
        navigation_mode: 'hidden' as const,
        hidden_location: 'page' as const,
        page_slug: 'secret-form',
      },
    ];
    render(<FooterLinksEditor footerLinks={links} sections={sections} onChange={onChange} />);

    // Hidden+page section should appear as an option
    const hiddenOption = screen.getByRole('option', { name: /Hidden Form/ });
    expect(hiddenOption).toBeDefined();

    // Click it to select
    fireEvent.click(hiddenOption);
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ target: 'secret-form' }),
    ]);
  });
});
