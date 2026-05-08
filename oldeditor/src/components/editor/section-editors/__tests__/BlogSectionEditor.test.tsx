import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BlogSectionEditor } from '../BlogSectionEditor';
import type { Section } from '@/types/page';

// Mock Radix Select with native HTML select for jsdom compatibility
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
          if (child.type?.displayName === 'MockSelectTrigger') {
            return React.cloneElement(child, { currentValue: value });
          }
          return child;
        })}
      </div>
    ),
    SelectTrigger: Object.assign(
      ({ children, ...props }: any) => <button role="combobox" {...props}>{children}</button>,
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

const createMockSection = (contentOverrides = {}): Section => ({
  id: 1,
  type: 'blog',
  label: 'Blog',
  layout: 'card',
  show: true,
  sort_order: 0,
  content: {
    title: 'Latest Posts',
    blogLayout: 'grid',
    postCount: 6,
    showViewAll: true,
    ...contentOverrides,
  },
});

describe('BlogSectionEditor', () => {
  let onChange: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    onChange = vi.fn();
  });

  it('renders all form fields (lines 12-13, 22)', () => {
    render(<BlogSectionEditor section={createMockSection()} onChange={onChange} />);
    expect(screen.getByText('Section Title')).toBeInTheDocument();
    expect(screen.getByText('Layout')).toBeInTheDocument();
    expect(screen.getByText('Number of Posts to Show')).toBeInTheDocument();
    expect(screen.getByText('Show "View All" Button')).toBeInTheDocument();
  });

  it('calls onChange when title changes (line 28)', () => {
    render(<BlogSectionEditor section={createMockSection()} onChange={onChange} />);
    const input = screen.getByDisplayValue('Latest Posts');
    fireEvent.change(input, { target: { value: 'My Blog' } });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({ title: 'My Blog' }),
      }),
    );
  });

  it('calls onChange when blogLayout changes (line 38)', async () => {
    render(<BlogSectionEditor section={createMockSection()} onChange={onChange} />);
    // Click the "List" option
    const listOption = screen.getByRole('option', { name: /list/i });
    listOption.click();
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({ blogLayout: 'list' }),
      }),
    );
  });

  it('calls onChange when postCount changes (line 58)', () => {
    render(<BlogSectionEditor section={createMockSection()} onChange={onChange} />);
    const input = screen.getByDisplayValue('6');
    fireEvent.change(input, { target: { value: '3' } });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({ postCount: 3 }),
      }),
    );
  });

  it('defaults postCount to 6 when NaN (line 58)', () => {
    render(<BlogSectionEditor section={createMockSection()} onChange={onChange} />);
    const input = screen.getByDisplayValue('6');
    fireEvent.change(input, { target: { value: '' } });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({ postCount: 6 }),
      }),
    );
  });

  it('calls onChange when showViewAll changes (line 67)', () => {
    render(<BlogSectionEditor section={createMockSection()} onChange={onChange} />);
    // Click the "No" option for showViewAll
    const noOption = screen.getByRole('option', { name: 'No' });
    noOption.click();
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({ showViewAll: false }),
      }),
    );
  });

  it('displays existing section content values', () => {
    render(
      <BlogSectionEditor
        section={createMockSection({ title: 'My Posts', postCount: 3 })}
        onChange={onChange}
      />,
    );
    expect(screen.getByDisplayValue('My Posts')).toBeInTheDocument();
    expect(screen.getByDisplayValue('3')).toBeInTheDocument();
  });
});
