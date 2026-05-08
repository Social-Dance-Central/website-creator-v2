import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ScriptEditor } from '../ScriptEditor';

describe('ScriptEditor', () => {
  const defaultOnChange = vi.fn();
  const defaultOnAlignmentChange = vi.fn();

  const defaultProps = {
    scriptContent: '<script>console.log("hello")</script>',
    alignment: 'center' as const,
    onChange: defaultOnChange,
    onAlignmentChange: defaultOnAlignmentChange,
  };

  beforeEach(() => {
    defaultOnChange.mockClear();
    defaultOnAlignmentChange.mockClear();
  });

  it('renders key labels', () => {
    render(<ScriptEditor {...defaultProps} />);
    expect(screen.getByText('Script Code')).toBeDefined();
    expect(screen.getByText('Content Alignment')).toBeDefined();
  });

  it('renders warning alert', () => {
    render(<ScriptEditor {...defaultProps} />);
    expect(screen.getByText(/only add scripts from trusted sources/i)).toBeDefined();
  });

  it('renders textarea with value', () => {
    render(<ScriptEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('<script>console.log("hello")</script>')).toBeDefined();
  });

  it('calls onChange when content changes', async () => {
    render(<ScriptEditor {...defaultProps} />);
    const textarea = screen.getByDisplayValue('<script>console.log("hello")</script>');
    await userEvent.clear(textarea);
    await userEvent.type(textarea, 'new script');
    expect(defaultOnChange).toHaveBeenCalled();
  });

  it('renders alignment radio options', () => {
    render(<ScriptEditor {...defaultProps} />);
    expect(screen.getByText('Original')).toBeDefined();
    expect(screen.getByText('Left')).toBeDefined();
    expect(screen.getByText('Center')).toBeDefined();
    expect(screen.getByText('Right')).toBeDefined();
  });

  it('renders helper text', () => {
    render(<ScriptEditor {...defaultProps} />);
    expect(screen.getByText(/paste tracking codes, chat widgets/i)).toBeDefined();
  });

  it('renders with empty defaults', () => {
    render(<ScriptEditor onChange={defaultOnChange} onAlignmentChange={defaultOnAlignmentChange} />);
    expect(screen.getByText('Script Code')).toBeDefined();
    expect(screen.getByText('Content Alignment')).toBeDefined();
  });

  it('calls onAlignmentChange when a radio option is clicked (line 47)', async () => {
    render(<ScriptEditor {...defaultProps} />);
    const leftRadio = screen.getByLabelText(/Left/);
    await userEvent.click(leftRadio);
    expect(defaultOnAlignmentChange).toHaveBeenCalledWith('left');
  });
});
