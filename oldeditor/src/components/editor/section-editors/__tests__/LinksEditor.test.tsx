import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Mock Select to use native HTML for jsdom compatibility
vi.mock('@/components/ui/select', () => ({
  Select: ({ children, value, onValueChange }: any) => (
    <select data-testid="link-select" value={value || ''} onChange={(e: any) => onValueChange?.(e.target.value)}>
      {children}
    </select>
  ),
  SelectTrigger: ({ children }: any) => <>{children}</>,
  SelectContent: ({ children }: any) => <>{children}</>,
  SelectItem: ({ children, value }: any) => <option value={value}>{children}</option>,
  SelectValue: ({ placeholder }: any) => <option value="">{placeholder}</option>,
}));

import { LinksEditor } from '../LinksEditor';

describe('LinksEditor', () => {
  const defaultSections = [
    { id: 1, type: 'about', label: 'About Us', show: true, sort_order: 1, layout: 'card' as const, content: {} },
    { id: 2, type: 'gallery', label: 'Gallery', show: true, sort_order: 2, layout: 'card' as const, content: {} },
    { id: 3, type: 'info', label: 'Hidden', show: false, sort_order: 3, layout: 'card' as const, content: {} },
  ];

  it('renders empty state message', () => {
    render(<LinksEditor links={[]} sections={[]} onChange={vi.fn()} />);
    expect(screen.getByText(/No links yet/)).toBeDefined();
  });

  it('renders the Add Link button', () => {
    render(<LinksEditor links={[]} sections={[]} onChange={vi.fn()} />);
    expect(screen.getByText('Add Link')).toBeDefined();
  });

  it('calls onChange when Add Link is clicked', async () => {
    const onChange = vi.fn();
    render(<LinksEditor links={[]} sections={[]} onChange={onChange} />);
    await userEvent.click(screen.getByText('Add Link'));
    expect(onChange).toHaveBeenCalledWith([
      { label: '', type: 'url', target: '', showInHero: false },
    ]);
  });

  it('renders link label input', () => {
    const links = [{ label: 'My Link', type: 'url' as const, target: 'https://test.com', showInHero: false }];
    render(<LinksEditor links={links} sections={[]} onChange={vi.fn()} />);
    expect(screen.getByDisplayValue('My Link')).toBeDefined();
  });

  it('renders link target input for url type', () => {
    const links = [{ label: 'Link', type: 'url' as const, target: 'https://test.com', showInHero: false }];
    render(<LinksEditor links={links} sections={[]} onChange={vi.fn()} />);
    expect(screen.getByDisplayValue('https://test.com')).toBeDefined();
  });

  it('renders placeholder for whatsapp type', () => {
    const links = [{ label: 'WA', type: 'whatsapp' as const, target: '', showInHero: false }];
    render(<LinksEditor links={links} sections={[]} onChange={vi.fn()} />);
    expect(screen.getByPlaceholderText('+1234567890')).toBeDefined();
  });

  it('renders placeholder for url type', () => {
    const links = [{ label: 'URL', type: 'url' as const, target: '', showInHero: false }];
    render(<LinksEditor links={links} sections={[]} onChange={vi.fn()} />);
    expect(screen.getByPlaceholderText('https://example.com')).toBeDefined();
  });

  it('renders showInHero checkbox', () => {
    const links = [{ label: 'Link', type: 'url' as const, target: '', showInHero: false }];
    render(<LinksEditor links={links} sections={[]} onChange={vi.fn()} />);
    expect(screen.getByText('Show as secondary button in hero')).toBeDefined();
  });

  it('calls onChange when showInHero is toggled', async () => {
    const onChange = vi.fn();
    const links = [{ label: 'Link', type: 'url' as const, target: '', showInHero: false }];
    render(<LinksEditor links={links} sections={[]} onChange={onChange} />);
    const checkbox = screen.getByRole('checkbox');
    await userEvent.click(checkbox);
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ showInHero: true }),
    ]);
  });

  it('calls onChange when label is typed', async () => {
    const onChange = vi.fn();
    const links = [{ label: 'Link', type: 'url' as const, target: '', showInHero: false }];
    render(<LinksEditor links={links} sections={[]} onChange={onChange} />);
    const input = screen.getByDisplayValue('Link');
    await userEvent.type(input, '!');
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ label: 'Link!' }),
    ]);
  });

  it('calls onChange when target is typed', async () => {
    const onChange = vi.fn();
    const links = [{ label: 'Link', type: 'url' as const, target: 'https://a.com', showInHero: false }];
    render(<LinksEditor links={links} sections={[]} onChange={onChange} />);
    const input = screen.getByDisplayValue('https://a.com');
    await userEvent.type(input, '/b');
    expect(onChange).toHaveBeenCalled();
  });

  it('calls onChange when remove button is clicked', async () => {
    const onChange = vi.fn();
    const links = [
      { label: 'A', type: 'url' as const, target: '', showInHero: false },
      { label: 'B', type: 'url' as const, target: '', showInHero: false },
    ];
    render(<LinksEditor links={links} sections={[]} onChange={onChange} />);
    const removeButtons = screen.getAllByRole('button').filter(
      (btn) => btn.className.includes('destructive')
    );
    await userEvent.click(removeButtons[0]);
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ label: 'B' }),
    ]);
  });

  it('renders with undefined links (defaults to empty)', () => {
    render(<LinksEditor sections={[]} onChange={vi.fn()} />);
    expect(screen.getByText(/No links yet/)).toBeDefined();
  });

  it('renders multiple links', () => {
    const links = [
      { label: 'First', type: 'url' as const, target: '', showInHero: false },
      { label: 'Second', type: 'url' as const, target: '', showInHero: false },
    ];
    render(<LinksEditor links={links} sections={defaultSections} onChange={vi.fn()} />);
    expect(screen.getByDisplayValue('First')).toBeDefined();
    expect(screen.getByDisplayValue('Second')).toBeDefined();
  });

  it('appends to existing links when Add Link is clicked', async () => {
    const onChange = vi.fn();
    const links = [{ label: 'Existing', type: 'url' as const, target: '', showInHero: false }];
    render(<LinksEditor links={links} sections={[]} onChange={onChange} />);
    await userEvent.click(screen.getByText('Add Link'));
    expect(onChange).toHaveBeenCalledWith([
      { label: 'Existing', type: 'url', target: '', showInHero: false },
      { label: '', type: 'url', target: '', showInHero: false },
    ]);
  });

  it('renders with whatsapp link type showing correct placeholder', () => {
    const links = [{ label: 'WA', type: 'whatsapp' as const, target: '+1555', showInHero: false }];
    render(<LinksEditor links={links} sections={[]} onChange={vi.fn()} />);
    expect(screen.getByDisplayValue('+1555')).toBeDefined();
  });

  it('renders checkbox checked when showInHero is true', () => {
    const links = [{ label: 'Link', type: 'url' as const, target: '', showInHero: true }];
    render(<LinksEditor links={links} sections={[]} onChange={vi.fn()} />);
    const checkbox = screen.getByRole('checkbox');
    expect(checkbox).toBeChecked();
  });

  // --- Tests for link type Select interaction (lines 69-78) ---

  it('calls onChange with updated type when link type select changes to whatsapp', () => {
    const onChange = vi.fn();
    const links = [{ label: 'Link', type: 'url' as const, target: 'https://test.com', showInHero: false }];
    render(<LinksEditor links={links} sections={[]} onChange={onChange} />);

    // The first select is the link type select
    const selects = screen.getAllByTestId('link-select');
    fireEvent.change(selects[0], { target: { value: 'whatsapp' } });
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ type: 'whatsapp' }),
    ]);
  });

  it('calls onChange with updated type when link type select changes to scroll', () => {
    const onChange = vi.fn();
    const links = [{ label: 'Link', type: 'url' as const, target: '', showInHero: false }];
    render(<LinksEditor links={links} sections={defaultSections} onChange={onChange} />);

    const selects = screen.getAllByTestId('link-select');
    fireEvent.change(selects[0], { target: { value: 'scroll' } });
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ type: 'scroll' }),
    ]);
  });

  // --- Tests for scroll-to-section Select (lines 80-97) ---

  it('renders section select when link type is scroll', () => {
    const links = [{ label: 'Scroll', type: 'scroll' as const, target: '', showInHero: false }];
    render(<LinksEditor links={links} sections={defaultSections} onChange={vi.fn()} />);

    // Should render visible sections as options
    // defaultSections has About Us (show:true), Gallery (show:true), Hidden (show:false)
    const options = screen.getAllByRole('option');
    // Should include "About Us" and "Gallery" but not "Hidden"
    const optionTexts = options.map(o => o.textContent);
    expect(optionTexts.some(t => t?.includes('About Us'))).toBe(true);
    expect(optionTexts.some(t => t?.includes('Gallery'))).toBe(true);
    expect(optionTexts.some(t => t?.includes('Hidden'))).toBe(false);
  });

  it('calls onChange with target when section is selected in scroll mode', () => {
    const onChange = vi.fn();
    const links = [{ label: 'Scroll', type: 'scroll' as const, target: '', showInHero: false }];
    render(<LinksEditor links={links} sections={defaultSections} onChange={onChange} />);

    // Find the section select (second select when type is scroll)
    const selects = screen.getAllByTestId('link-select');
    // selects[0] is the type select, selects[1] is the section select
    fireEvent.change(selects[1], { target: { value: '1' } });
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ target: '1' }),
    ]);
  });

  it('renders section label for sections that have one in scroll dropdown', () => {
    const links = [{ label: 'Go', type: 'scroll' as const, target: '1', showInHero: false }];
    render(<LinksEditor links={links} sections={defaultSections} onChange={vi.fn()} />);
    // The select should show section labels
    expect(screen.getByText('About Us')).toBeDefined();
    expect(screen.getByText('Gallery')).toBeDefined();
  });
});
