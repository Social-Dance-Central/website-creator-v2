import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../RichTextEditor', () => ({
  RichTextEditor: ({ content, onChange, placeholder, pageId }: any) => (
    <input
      data-testid="rich-text-editor"
      value={content || ''}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      data-page-id={pageId || ''}
    />
  ),
}));

import { AboutEditor } from '../AboutEditor';

describe('AboutEditor', () => {
  it('renders the About Content label', () => {
    render(<AboutEditor onChange={vi.fn()} />);
    expect(screen.getByText('About Content')).toBeInTheDocument();
  });

  it('renders the RichTextEditor with content', () => {
    render(<AboutEditor content="<p>Hello world</p>" onChange={vi.fn()} />);
    const editor = screen.getByTestId('rich-text-editor') as HTMLInputElement;
    expect(editor.value).toBe('<p>Hello world</p>');
  });

  it('renders with empty content by default', () => {
    render(<AboutEditor onChange={vi.fn()} />);
    const editor = screen.getByTestId('rich-text-editor') as HTMLInputElement;
    expect(editor.value).toBe('');
  });

  it('passes placeholder to RichTextEditor', () => {
    render(<AboutEditor onChange={vi.fn()} />);
    expect(screen.getByPlaceholderText('Tell your story...')).toBeInTheDocument();
  });

  it('passes pageId to RichTextEditor', () => {
    render(<AboutEditor onChange={vi.fn()} pageId="page-123" />);
    const editor = screen.getByTestId('rich-text-editor');
    expect(editor.getAttribute('data-page-id')).toBe('page-123');
  });

  it('calls onChange when content changes', async () => {
    const onChange = vi.fn();
    render(<AboutEditor onChange={onChange} />);
    const editor = screen.getByTestId('rich-text-editor');
    await userEvent.type(editor, 'Hello');
    expect(onChange).toHaveBeenCalled();
  });
});
