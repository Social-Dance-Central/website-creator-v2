import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ShortcodeEditor } from '../ShortcodeEditor';

describe('ShortcodeEditor', () => {
  const defaultOnChange = vi.fn();
  const defaultOnAlignmentChange = vi.fn();

  const defaultProps = {
    shortcodeContent: '<iframe src="https://embed.example.com"></iframe>',
    alignment: 'center' as const,
    onChange: defaultOnChange,
    onAlignmentChange: defaultOnAlignmentChange,
  };

  beforeEach(() => {
    defaultOnChange.mockClear();
    defaultOnAlignmentChange.mockClear();
  });

  it('renders key labels', () => {
    render(<ShortcodeEditor {...defaultProps} />);
    expect(screen.getByText('Shortcode / Embed Code')).toBeDefined();
    expect(screen.getByText('Content Alignment')).toBeDefined();
  });

  it('renders warning alert', () => {
    render(<ShortcodeEditor {...defaultProps} />);
    expect(screen.getByText(/only add shortcodes from trusted sources/i)).toBeDefined();
  });

  it('renders textarea with value', () => {
    render(<ShortcodeEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('<iframe src="https://embed.example.com"></iframe>')).toBeDefined();
  });

  it('calls onChange when content changes', async () => {
    render(<ShortcodeEditor {...defaultProps} />);
    const textarea = screen.getByDisplayValue('<iframe src="https://embed.example.com"></iframe>');
    await userEvent.clear(textarea);
    await userEvent.type(textarea, 'new code');
    expect(defaultOnChange).toHaveBeenCalled();
  });

  it('renders alignment radio options', () => {
    render(<ShortcodeEditor {...defaultProps} />);
    expect(screen.getByText('Original')).toBeDefined();
    expect(screen.getByText('Left')).toBeDefined();
    expect(screen.getByText('Center')).toBeDefined();
    expect(screen.getByText('Right')).toBeDefined();
  });

  it('renders helper text', () => {
    render(<ShortcodeEditor {...defaultProps} />);
    expect(screen.getByText(/paste embed codes, shortcodes, or widget snippets/i)).toBeDefined();
  });

  it('renders with empty defaults', () => {
    render(<ShortcodeEditor onChange={defaultOnChange} onAlignmentChange={defaultOnAlignmentChange} />);
    expect(screen.getByText('Shortcode / Embed Code')).toBeDefined();
  });

  it('calls onAlignmentChange when a radio option is clicked (line 47)', async () => {
    render(<ShortcodeEditor {...defaultProps} />);
    const leftRadio = screen.getByLabelText(/Left/);
    await userEvent.click(leftRadio);
    expect(defaultOnAlignmentChange).toHaveBeenCalledWith('left');
  });
});
