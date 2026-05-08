import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HtmlBlockEditor } from '../HtmlBlockEditor';

describe('HtmlBlockEditor', () => {
  const defaultOnChange = vi.fn();
  const defaultOnAlignmentChange = vi.fn();

  const defaultProps = {
    title: 'My HTML Section',
    htmlContent: '<div>Hello World</div>',
    alignment: 'center' as const,
    onChange: defaultOnChange,
    onAlignmentChange: defaultOnAlignmentChange,
  };

  beforeEach(() => {
    defaultOnChange.mockClear();
    defaultOnAlignmentChange.mockClear();
  });

  it('renders key labels', () => {
    render(<HtmlBlockEditor {...defaultProps} />);
    expect(screen.getByText('Title (Optional)')).toBeDefined();
    expect(screen.getByText('HTML Content')).toBeDefined();
    expect(screen.getByText('Content Alignment')).toBeDefined();
  });

  it('renders inputs with values', () => {
    render(<HtmlBlockEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('My HTML Section')).toBeDefined();
    expect(screen.getByDisplayValue('<div>Hello World</div>')).toBeDefined();
  });

  it('calls onChange when title changes', async () => {
    render(<HtmlBlockEditor {...defaultProps} />);
    const input = screen.getByDisplayValue('My HTML Section');
    await userEvent.clear(input);
    await userEvent.type(input, 'New Title');
    expect(defaultOnChange).toHaveBeenCalledWith('title', expect.any(String));
  });

  it('calls onChange when HTML content changes', async () => {
    render(<HtmlBlockEditor {...defaultProps} />);
    const textarea = screen.getByDisplayValue('<div>Hello World</div>');
    await userEvent.clear(textarea);
    await userEvent.type(textarea, '<p>New</p>');
    expect(defaultOnChange).toHaveBeenCalledWith('htmlContent', expect.any(String));
  });

  it('renders alignment radio options', () => {
    render(<HtmlBlockEditor {...defaultProps} />);
    expect(screen.getByText('Original')).toBeDefined();
    expect(screen.getByText('Left')).toBeDefined();
    expect(screen.getByText('Center')).toBeDefined();
    expect(screen.getByText('Right')).toBeDefined();
  });

  it('renders helper text', () => {
    render(<HtmlBlockEditor {...defaultProps} />);
    expect(screen.getByText(/paste embed codes from eventbrite/i)).toBeDefined();
  });

  it('renders with empty defaults', () => {
    render(<HtmlBlockEditor onChange={defaultOnChange} onAlignmentChange={defaultOnAlignmentChange} />);
    expect(screen.getByText('Title (Optional)')).toBeDefined();
    expect(screen.getByText('HTML Content')).toBeDefined();
  });

  it('calls onAlignmentChange when a radio option is clicked (line 52)', async () => {
    render(<HtmlBlockEditor {...defaultProps} />);
    // Click the "Left" radio option
    const leftRadio = screen.getByLabelText(/Left/);
    await userEvent.click(leftRadio);
    expect(defaultOnAlignmentChange).toHaveBeenCalledWith('left');
  });

  it('calls onAlignmentChange with "none" when Original is clicked', async () => {
    render(<HtmlBlockEditor {...defaultProps} />);
    const noneRadio = screen.getByLabelText(/Original/);
    await userEvent.click(noneRadio);
    expect(defaultOnAlignmentChange).toHaveBeenCalledWith('none');
  });
});
