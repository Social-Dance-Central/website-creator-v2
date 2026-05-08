import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { CountdownEditor } from '../CountdownEditor';

describe('CountdownEditor', () => {
  const defaultProps = {
    onChange: vi.fn(),
  };

  it('renders "Target Date" label', () => {
    render(<CountdownEditor {...defaultProps} />);
    expect(screen.getByText('Target Date')).toBeDefined();
  });

  it('renders date picker button with placeholder when no date', () => {
    render(<CountdownEditor {...defaultProps} />);
    expect(screen.getByText('Pick a date')).toBeDefined();
  });

  it('renders formatted date when targetDate is provided', () => {
    render(<CountdownEditor {...defaultProps} targetDate="2026-12-31" />);
    expect(screen.getByText(/December 31/)).toBeDefined();
  });

  it('renders "Target Time" label and time input', () => {
    render(<CountdownEditor {...defaultProps} />);
    expect(screen.getByText('Target Time')).toBeDefined();
    const timeInput = screen.getByLabelText('Target Time');
    expect(timeInput).toBeDefined();
    expect(timeInput.getAttribute('type')).toBe('time');
  });

  it('renders default target time as 00:00', () => {
    render(<CountdownEditor {...defaultProps} />);
    const timeInput = screen.getByLabelText('Target Time') as HTMLInputElement;
    expect(timeInput.value).toBe('00:00');
  });

  it('calls onChange when time changes', async () => {
    const onChange = vi.fn();
    render(<CountdownEditor onChange={onChange} targetTime="00:00" />);

    const timeInput = screen.getByLabelText('Target Time');
    await userEvent.clear(timeInput);
    await userEvent.type(timeInput, '14:30');
    expect(onChange).toHaveBeenCalledWith('countdownTargetTime', expect.any(String));
  });

  it('renders "Expired Message" label and textarea', () => {
    render(<CountdownEditor {...defaultProps} />);
    expect(screen.getByText('Expired Message')).toBeDefined();
    const textarea = screen.getByLabelText('Expired Message');
    expect(textarea).toBeDefined();
  });

  it('renders default expired text', () => {
    render(<CountdownEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('Event Started!')).toBeDefined();
  });

  it('calls onChange when expired text changes', async () => {
    const onChange = vi.fn();
    render(<CountdownEditor onChange={onChange} />);

    const textarea = screen.getByLabelText('Expired Message');
    await userEvent.clear(textarea);
    await userEvent.type(textarea, 'Done!');
    expect(onChange).toHaveBeenCalledWith('countdownExpiredText', expect.any(String));
  });

  it('renders "Display Style" label with all 6 style options', () => {
    render(<CountdownEditor {...defaultProps} />);
    expect(screen.getByText('Display Style')).toBeDefined();
    expect(screen.getByText('Cards')).toBeDefined();
    expect(screen.getByText('Simple')).toBeDefined();
    expect(screen.getByText('Flip')).toBeDefined();
    expect(screen.getByText('Minimal')).toBeDefined();
    expect(screen.getByText('Circles')).toBeDefined();
    expect(screen.getByText('Underline')).toBeDefined();
  });

  it('has "cards" style selected by default', () => {
    render(<CountdownEditor {...defaultProps} />);
    const cardsRadio = screen.getByRole('radio', { name: 'Cards' });
    expect(cardsRadio.getAttribute('data-state')).toBe('checked');
  });

  it('calls onChange when style is changed', async () => {
    const onChange = vi.fn();
    render(<CountdownEditor onChange={onChange} style="cards" />);

    await userEvent.click(screen.getByLabelText('Flip'));
    expect(onChange).toHaveBeenCalledWith('countdownStyle', 'flip');
  });

  it('renders alignment section with 3 options', () => {
    render(<CountdownEditor {...defaultProps} />);
    expect(screen.getByLabelText('Left')).toBeDefined();
    expect(screen.getByLabelText('Center')).toBeDefined();
    expect(screen.getByLabelText('Right')).toBeDefined();
  });

  it('has "center" alignment selected by default', () => {
    render(<CountdownEditor {...defaultProps} />);
    const centerRadio = screen.getByRole('radio', { name: 'Center' });
    expect(centerRadio.getAttribute('data-state')).toBe('checked');
  });

  it('calls onChange when alignment is changed', async () => {
    const onChange = vi.fn();
    render(<CountdownEditor onChange={onChange} alignment="center" />);

    await userEvent.click(screen.getByLabelText('Left'));
    expect(onChange).toHaveBeenCalledWith('countdownAlignment', 'left');
  });

  it('renders helper text for time field', () => {
    render(<CountdownEditor {...defaultProps} />);
    expect(screen.getByText(/defaults to midnight/i)).toBeDefined();
  });

  it('renders helper text for expired message', () => {
    render(<CountdownEditor {...defaultProps} />);
    expect(screen.getByText(/message shown when countdown reaches zero/i)).toBeDefined();
  });

  it('renders with custom props', () => {
    render(
      <CountdownEditor
        targetDate="2026-06-15"
        targetTime="18:00"
        expiredText="All done!"
        style="flip"
        alignment="right"
        onChange={vi.fn()}
      />
    );
    expect(screen.getByText(/June 15/)).toBeDefined();
    expect((screen.getByLabelText('Target Time') as HTMLInputElement).value).toBe('18:00');
    expect(screen.getByDisplayValue('All done!')).toBeDefined();
    expect(screen.getByRole('radio', { name: 'Flip' }).getAttribute('data-state')).toBe('checked');
    expect(screen.getByRole('radio', { name: 'Right' }).getAttribute('data-state')).toBe('checked');
  });

  it('calls onChange with formatted date when a date is selected via Calendar (handleDateSelect lines 40-46)', async () => {
    const onChange = vi.fn();
    render(<CountdownEditor onChange={onChange} />);

    // Open the popover by clicking the date button
    const dateButton = screen.getByText('Pick a date');
    await userEvent.click(dateButton);

    // The Calendar component should be visible. Find a date to click on.
    // In the Radix Calendar, days are rendered as buttons. Let's click one.
    // We need to find an actual day number button within the calendar.
    const dayButtons = screen.getAllByRole('gridcell').filter(
      (cell) => cell.textContent && !isNaN(Number(cell.textContent)) && Number(cell.textContent) > 0
    );
    expect(dayButtons.length).toBeGreaterThan(0);
    // Click a day button - this triggers Calendar's onSelect which calls handleDateSelect
    const button = dayButtons[0].querySelector('button') || dayButtons[0];
    await userEvent.click(button);
    // handleDateSelect should format the date and call onChange with 'countdownTargetDate'
    expect(onChange).toHaveBeenCalledWith('countdownTargetDate', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
  });

  it('does not call onChange when handleDateSelect receives undefined (line 41 falsy branch)', async () => {
    // Mock Calendar so it exposes a button that calls onSelect(undefined) deterministically.
    // react-day-picker single-mode does not reliably emit onSelect(undefined) from UI
    // interaction, so we exercise the falsy branch of handleDateSelect via a stubbed Calendar.
    vi.resetModules();
    vi.doMock('@/components/ui/calendar', () => ({
      Calendar: ({ onSelect }: { onSelect?: (date: Date | undefined) => void }) => (
        <button type="button" data-testid="clear-date" onClick={() => onSelect?.(undefined)}>
          clear
        </button>
      ),
    }));

    const { CountdownEditor: MockedCountdownEditor } = await import('../CountdownEditor');

    const onChange = vi.fn();
    render(<MockedCountdownEditor onChange={onChange} targetDate="2026-02-15" />);

    // Open the popover, then click the stub button that triggers onSelect(undefined).
    await userEvent.click(screen.getByText(/February 15/));
    await userEvent.click(screen.getByTestId('clear-date'));

    // handleDateSelect(undefined) hits the falsy branch of `if (date)`.
    // onChange should NOT have been called with 'countdownTargetDate'.
    expect(onChange).not.toHaveBeenCalledWith('countdownTargetDate', expect.anything());

    vi.doUnmock('@/components/ui/calendar');
    vi.resetModules();
  });
});
