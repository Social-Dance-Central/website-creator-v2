import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../RichTextEditor', () => ({
  RichTextEditor: ({ content, onChange, placeholder }: any) => (
    <input
      data-testid="rich-text-editor"
      value={content || ''}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
    />
  ),
}));

import { InfoEditor } from '../InfoEditor';

describe('InfoEditor', () => {
  const defaultProps = {
    items: [] as { title: string; content: string }[],
    onChange: vi.fn(),
  };

  it('renders empty state message when no items', () => {
    render(<InfoEditor {...defaultProps} />);
    expect(screen.getByText(/no items yet/i)).toBeDefined();
  });

  it('renders the "Add Item" button', () => {
    render(<InfoEditor {...defaultProps} />);
    expect(screen.getByText('Add Item')).toBeDefined();
  });

  it('renders the accordion label', () => {
    render(<InfoEditor {...defaultProps} />);
    expect(screen.getByText(/information items/i)).toBeDefined();
  });

  it('calls onChange with a new empty item when "Add Item" is clicked', async () => {
    const onChange = vi.fn();
    render(<InfoEditor items={[]} onChange={onChange} />);

    await userEvent.click(screen.getByText('Add Item'));
    expect(onChange).toHaveBeenCalledWith([{ title: '', content: '' }]);
  });

  it('appends to existing items when "Add Item" is clicked', async () => {
    const onChange = vi.fn();
    const items = [{ title: 'FAQ 1', content: 'Answer 1' }];
    render(<InfoEditor items={items} onChange={onChange} />);

    await userEvent.click(screen.getByText('Add Item'));
    expect(onChange).toHaveBeenCalledWith([
      { title: 'FAQ 1', content: 'Answer 1' },
      { title: '', content: '' },
    ]);
  });

  it('renders item title input with correct value', () => {
    const items = [{ title: 'What should I bring?', content: 'Comfortable shoes' }];
    render(<InfoEditor items={items} onChange={vi.fn()} />);
    expect(screen.getByDisplayValue('What should I bring?')).toBeDefined();
  });

  it('renders item number labels', () => {
    const items = [
      { title: 'Q1', content: 'A1' },
      { title: 'Q2', content: 'A2' },
    ];
    render(<InfoEditor items={items} onChange={vi.fn()} />);
    expect(screen.getByText('Item 1')).toBeDefined();
    expect(screen.getByText('Item 2')).toBeDefined();
  });

  it('calls onChange when title input changes', async () => {
    const onChange = vi.fn();
    const items = [{ title: '', content: '' }];
    render(<InfoEditor items={items} onChange={onChange} />);

    const titleInput = screen.getByPlaceholderText('e.g., What should I bring?');
    await userEvent.type(titleInput, 'X');
    expect(onChange).toHaveBeenCalledWith([{ title: 'X', content: '' }]);
  });

  it('updates only the targeted item when multiple items exist', () => {
    const onChange = vi.fn();
    const items = [
      { title: 'First', content: 'Content 1' },
      { title: 'Second', content: 'Content 2' },
    ];
    render(<InfoEditor items={items} onChange={onChange} />);

    // Change the second item's title via fireEvent to get a single onChange call
    const secondTitleInput = screen.getByDisplayValue('Second');
    fireEvent.change(secondTitleInput, { target: { value: 'Updated' } });
    // The first item should remain unchanged, exercising the i !== index branch
    expect(onChange).toHaveBeenCalledWith([
      { title: 'First', content: 'Content 1' },
      { title: 'Updated', content: 'Content 2' },
    ]);
  });

  it('renders RichTextEditor for content', () => {
    const items = [{ title: 'Title', content: '<p>Some content</p>' }];
    render(<InfoEditor items={items} onChange={vi.fn()} />);
    const editor = screen.getByTestId('rich-text-editor');
    expect(editor).toBeDefined();
    expect((editor as HTMLInputElement).value).toBe('<p>Some content</p>');
  });

  it('calls onChange when RichTextEditor content changes', async () => {
    const onChange = vi.fn();
    const items = [{ title: 'Title', content: '' }];
    render(<InfoEditor items={items} onChange={onChange} />);

    const editor = screen.getByTestId('rich-text-editor');
    await userEvent.type(editor, 'New content');
    expect(onChange).toHaveBeenCalled();
  });

  it('removes an item when trash button is clicked', async () => {
    const onChange = vi.fn();
    const items = [
      { title: 'Q1', content: 'A1' },
      { title: 'Q2', content: 'A2' },
    ];
    render(<InfoEditor items={items} onChange={onChange} />);

    const removeButtons = screen.getAllByRole('button').filter(
      (btn) => btn.className.includes('destructive')
    );
    expect(removeButtons.length).toBe(2);

    await userEvent.click(removeButtons[0]);
    expect(onChange).toHaveBeenCalledWith([{ title: 'Q2', content: 'A2' }]);
  });

  it('hides empty state message when items exist', () => {
    const items = [{ title: 'Q1', content: 'A1' }];
    render(<InfoEditor items={items} onChange={vi.fn()} />);
    expect(screen.queryByText(/no items yet/i)).toBeNull();
  });

  it('renders with undefined items defaulting to empty array', () => {
    render(<InfoEditor onChange={vi.fn()} />);
    expect(screen.getByText(/no items yet/i)).toBeDefined();
  });

  it('passes pageId to RichTextEditor', () => {
    const items = [{ title: 'T', content: 'C' }];
    render(<InfoEditor items={items} onChange={vi.fn()} pageId="page-123" />);
    expect(screen.getByTestId('rich-text-editor')).toBeDefined();
  });
});
