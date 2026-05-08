import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TicketTailorEditor } from '../TicketTailorEditor';

describe('TicketTailorEditor', () => {
  const defaultOnChange = vi.fn();
  const defaultOnAlignmentChange = vi.fn();

  const defaultProps = {
    ticketTailorShortcode: "[tt-event url='https://www.tickettailor.com/events/test']",
    alignment: 'none' as const,
    onChange: defaultOnChange,
    onAlignmentChange: defaultOnAlignmentChange,
  };

  beforeEach(() => {
    defaultOnChange.mockClear();
    defaultOnAlignmentChange.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders key labels', () => {
    render(<TicketTailorEditor {...defaultProps} />);
    expect(screen.getByText('TicketTailor Embed Code')).toBeDefined();
    expect(screen.getByText('Widget Alignment')).toBeDefined();
  });

  it('renders info alert', () => {
    render(<TicketTailorEditor {...defaultProps} />);
    expect(screen.getByText(/paste your tickettailor embed code/i)).toBeDefined();
  });

  it('renders textarea with value', () => {
    render(<TicketTailorEditor {...defaultProps} />);
    expect(screen.getByDisplayValue("[tt-event url='https://www.tickettailor.com/events/test']")).toBeDefined();
  });

  it('calls onChange when content changes', () => {
    vi.useFakeTimers();
    render(<TicketTailorEditor {...defaultProps} />);
    const textarea = screen.getByDisplayValue("[tt-event url='https://www.tickettailor.com/events/test']");
    fireEvent.change(textarea, { target: { value: 'new code' } });
    vi.advanceTimersByTime(500);
    expect(defaultOnChange).toHaveBeenCalled();
  });

  it('renders alignment radio options', () => {
    render(<TicketTailorEditor {...defaultProps} />);
    expect(screen.getByText('Original')).toBeDefined();
    expect(screen.getByText('Left')).toBeDefined();
    expect(screen.getByText('Center')).toBeDefined();
    expect(screen.getByText('Right')).toBeDefined();
  });

  it('renders helper text', () => {
    render(<TicketTailorEditor {...defaultProps} />);
    expect(screen.getByText(/paste the embed code from tickettailor dashboard/i)).toBeDefined();
  });

  it('renders with empty defaults', () => {
    render(<TicketTailorEditor onChange={defaultOnChange} onAlignmentChange={defaultOnAlignmentChange} />);
    expect(screen.getByText('TicketTailor Embed Code')).toBeDefined();
    expect(screen.getByText('Widget Alignment')).toBeDefined();
  });

  it('calls onAlignmentChange when a radio option is clicked (line 52)', async () => {
    render(<TicketTailorEditor {...defaultProps} />);
    const leftRadio = screen.getByLabelText(/Left/);
    await userEvent.click(leftRadio);
    expect(defaultOnAlignmentChange).toHaveBeenCalledWith('left');
  });
});
