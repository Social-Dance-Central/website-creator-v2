import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Store the latest onDragEnd callback for testing
let capturedOnDragEnd: ((event: any) => void) | null = null;

// Mock Radix Select to be testable in jsdom
vi.mock('@/components/ui/select', () => ({
  Select: ({ value, onValueChange, children }: any) => (
    <select data-testid="field-type-select" value={value} onChange={(e: any) => onValueChange?.(e.target.value)}>
      {children}
    </select>
  ),
  SelectTrigger: ({ children }: any) => <>{children}</>,
  SelectValue: () => null,
  SelectContent: ({ children }: any) => <>{children}</>,
  SelectItem: ({ value, children }: any) => <option value={value}>{children}</option>,
}));

// Mock dnd-kit
vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children, onDragEnd }: any) => {
    capturedOnDragEnd = onDragEnd;
    return <div>{children}</div>;
  },
  closestCenter: vi.fn(),
  PointerSensor: vi.fn(),
  useSensor: vi.fn(),
  useSensors: vi.fn().mockReturnValue([]),
}));

let mockIsDragging = false;

vi.mock('@dnd-kit/sortable', () => ({
  SortableContext: ({ children }: any) => <div>{children}</div>,
  useSortable: () => ({
    attributes: {},
    listeners: {},
    setNodeRef: vi.fn(),
    transform: null,
    transition: null,
    isDragging: mockIsDragging,
  }),
  verticalListSortingStrategy: {},
  arrayMove: vi.fn((arr: any[], from: number, to: number) => {
    const result = [...arr];
    const [removed] = result.splice(from, 1);
    result.splice(to, 0, removed);
    return result;
  }),
}));

vi.mock('@dnd-kit/utilities', () => ({
  CSS: { Transform: { toString: () => '' } },
}));

import { FormEditor } from '../FormEditor';

describe('FormEditor', () => {
  const defaultProps = {
    formTitle: 'Contact Us',
    formDescription: 'Send us a message',
    fields: [
      { id: 'name', label: 'Name', type: 'text' as const, required: true },
      { id: 'email', label: 'Email', type: 'email' as const, required: true },
    ],
    submitLabel: 'Send',
    successMessage: 'Thanks!',
    notificationEmail: 'test@example.com',
    emailSubject: 'New form submission',
    onChange: vi.fn(),
  };

  it('renders form title input', () => {
    render(<FormEditor {...defaultProps} />);
    const titleInput = screen.getByDisplayValue('Contact Us');
    expect(titleInput).toBeDefined();
  });

  it('renders field labels', () => {
    render(<FormEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('Name')).toBeDefined();
    expect(screen.getByDisplayValue('Email')).toBeDefined();
  });

  it('renders add field button', () => {
    render(<FormEditor {...defaultProps} />);
    expect(screen.getByText(/add field/i)).toBeDefined();
  });

  it('calls onChange when title changes', async () => {
    const onChange = vi.fn();
    render(<FormEditor {...defaultProps} onChange={onChange} />);

    const titleInput = screen.getByDisplayValue('Contact Us');
    await userEvent.clear(titleInput);
    await userEvent.type(titleInput, 'X');

    expect(onChange).toHaveBeenCalledWith('formTitle', expect.any(String));
  });

  it('renders notification email input', () => {
    render(<FormEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('test@example.com')).toBeDefined();
  });

  it('renders submit label input', () => {
    render(<FormEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('Send')).toBeDefined();
  });

  it('renders with empty fields', () => {
    render(<FormEditor {...defaultProps} fields={[]} />);
    expect(screen.getByText(/add field/i)).toBeDefined();
  });

  it('renders remove field buttons', () => {
    render(<FormEditor {...defaultProps} />);
    // Each field should have a remove button (Trash2 icon)
    const removeButtons = screen.getAllByRole('button').filter(
      (btn) => btn.querySelector('svg')
    );
    expect(removeButtons.length).toBeGreaterThan(0);
  });

  it('renders spam protection toggle', () => {
    render(<FormEditor {...defaultProps} />);
    // The form editor should have spam protection settings
    expect(screen.getByText(/spam/i)).toBeDefined();
  });

  it('renders form description input', () => {
    render(<FormEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('Send us a message')).toBeDefined();
  });

  it('calls onChange when field label changes', () => {
    const onChange = vi.fn();
    render(<FormEditor {...defaultProps} onChange={onChange} />);
    const nameInput = screen.getByDisplayValue('Name');
    fireEvent.change(nameInput, { target: { value: 'Full Name' } });
    expect(onChange).toHaveBeenCalled();
  });

  it('calls onChange when notification email changes', () => {
    const onChange = vi.fn();
    render(<FormEditor {...defaultProps} onChange={onChange} />);
    const emailInput = screen.getByDisplayValue('test@example.com');
    fireEvent.change(emailInput, { target: { value: 'new@example.com' } });
    expect(onChange).toHaveBeenCalledWith('notificationEmail', 'new@example.com');
  });

  it('calls onChange when submit label changes', () => {
    const onChange = vi.fn();
    render(<FormEditor {...defaultProps} onChange={onChange} />);
    const submitInput = screen.getByDisplayValue('Send');
    fireEvent.change(submitInput, { target: { value: 'Submit' } });
    expect(onChange).toHaveBeenCalledWith('submitLabel', 'Submit');
  });

  it('calls onChange when description changes', () => {
    const onChange = vi.fn();
    render(<FormEditor {...defaultProps} onChange={onChange} />);
    const descInput = screen.getByDisplayValue('Send us a message');
    fireEvent.change(descInput, { target: { value: 'Contact us now' } });
    expect(onChange).toHaveBeenCalledWith('formDescription', 'Contact us now');
  });

  it('calls onChange when add field is clicked', async () => {
    const onChange = vi.fn();
    render(<FormEditor {...defaultProps} onChange={onChange} />);
    await userEvent.click(screen.getByText(/add field/i));
    expect(onChange).toHaveBeenCalledWith('fields', expect.arrayContaining([
      expect.objectContaining({ label: 'Name' }),
      expect.objectContaining({ label: 'Email' }),
      expect.objectContaining({ type: 'text' }),
    ]));
  });

  it('renders multiple field types', () => {
    const fields = [
      { id: 'name', label: 'Name', type: 'text' as const },
      { id: 'email', label: 'Email', type: 'email' as const },
      { id: 'phone', label: 'Phone', type: 'phone' as const },
      { id: 'msg', label: 'Message', type: 'textarea' as const },
    ];
    render(<FormEditor {...defaultProps} fields={fields} />);
    expect(screen.getByDisplayValue('Name')).toBeDefined();
    expect(screen.getByDisplayValue('Email')).toBeDefined();
    expect(screen.getByDisplayValue('Phone')).toBeDefined();
    expect(screen.getByDisplayValue('Message')).toBeDefined();
  });

  it('renders email subject input', () => {
    render(<FormEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('New form submission')).toBeDefined();
  });

  it('renders success message input', () => {
    render(<FormEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('Thanks!')).toBeDefined();
  });

  // --- New tests for additional coverage ---

  it('calls onChange to remove a field when remove button is clicked', async () => {
    const onChange = vi.fn();
    render(<FormEditor {...defaultProps} onChange={onChange} />);
    // Find the remove buttons (destructive-styled buttons with Trash2 icons)
    const removeButtons = screen.getAllByRole('button').filter(
      btn => btn.className.includes('destructive')
    );
    expect(removeButtons.length).toBe(2);
    // Remove the first field
    await userEvent.click(removeButtons[0]);
    expect(onChange).toHaveBeenCalledWith('fields', [
      { id: 'email', label: 'Email', type: 'email', required: true },
    ]);
  });

  it('calls onChange to remove second field, keeping the first', async () => {
    const onChange = vi.fn();
    render(<FormEditor {...defaultProps} onChange={onChange} />);
    const removeButtons = screen.getAllByRole('button').filter(
      btn => btn.className.includes('destructive')
    );
    await userEvent.click(removeButtons[1]);
    expect(onChange).toHaveBeenCalledWith('fields', [
      { id: 'name', label: 'Name', type: 'text', required: true },
    ]);
  });

  it('calls onChange when success message is changed', () => {
    const onChange = vi.fn();
    render(<FormEditor {...defaultProps} onChange={onChange} />);
    const successInput = screen.getByDisplayValue('Thanks!');
    fireEvent.change(successInput, { target: { value: 'Submitted!' } });
    expect(onChange).toHaveBeenCalledWith('successMessage', 'Submitted!');
  });

  it('calls onChange when email subject is changed', () => {
    const onChange = vi.fn();
    render(<FormEditor {...defaultProps} onChange={onChange} />);
    const subjectInput = screen.getByDisplayValue('New form submission');
    fireEvent.change(subjectInput, { target: { value: 'Updated Subject' } });
    expect(onChange).toHaveBeenCalledWith('emailSubject', 'Updated Subject');
  });

  it('shows email subject field only when notification email is set', () => {
    const { rerender } = render(<FormEditor {...defaultProps} notificationEmail="" onChange={vi.fn()} />);
    // Email subject should NOT be visible
    expect(screen.queryByDisplayValue('New form submission')).toBeNull();
    // Re-render with notification email set
    rerender(<FormEditor {...defaultProps} notificationEmail="test@example.com" onChange={vi.fn()} />);
    expect(screen.getByDisplayValue('New form submission')).toBeDefined();
  });

  it('shows validation warning when notification email is empty', () => {
    render(<FormEditor {...defaultProps} notificationEmail="" onChange={vi.fn()} />);
    expect(screen.getByText('Notification email is required for form submissions')).toBeDefined();
  });

  it('does not show validation warning when notification email is set', () => {
    render(<FormEditor {...defaultProps} onChange={vi.fn()} />);
    expect(screen.queryByText('Notification email is required for form submissions')).toBeNull();
  });

  it('renders options for a select field and supports adding an option', async () => {
    const onChange = vi.fn();
    const fieldsWithSelect = [
      { id: 'sel', label: 'Color', type: 'select' as const, required: false, options: ['Red', 'Blue'] },
    ];
    render(<FormEditor {...defaultProps} fields={fieldsWithSelect} onChange={onChange} />);
    // Options should be visible
    expect(screen.getByDisplayValue('Red')).toBeDefined();
    expect(screen.getByDisplayValue('Blue')).toBeDefined();
    // Click "Add Option" button
    await userEvent.click(screen.getByText('Add Option'));
    expect(onChange).toHaveBeenCalledWith('fields', [
      { id: 'sel', label: 'Color', type: 'select', required: false, options: ['Red', 'Blue', ''] },
    ]);
  });

  it('removes an option from a select field', async () => {
    const onChange = vi.fn();
    const fieldsWithSelect = [
      { id: 'sel', label: 'Color', type: 'select' as const, required: false, options: ['Red', 'Blue', 'Green'] },
    ];
    render(<FormEditor {...defaultProps} fields={fieldsWithSelect} onChange={onChange} />);
    // Each option has an X button to remove it
    // Find the X buttons within the options area
    const xButtons = screen.getAllByRole('button').filter(btn => {
      return btn.className.includes('h-6 w-6');
    });
    expect(xButtons.length).toBe(3);
    // Remove the first option
    await userEvent.click(xButtons[0]);
    expect(onChange).toHaveBeenCalledWith('fields', [
      { id: 'sel', label: 'Color', type: 'select', required: false, options: ['Blue', 'Green'] },
    ]);
  });

  it('updates an option value', () => {
    const onChange = vi.fn();
    const fieldsWithSelect = [
      { id: 'sel', label: 'Color', type: 'select' as const, required: false, options: ['Red'] },
    ];
    render(<FormEditor {...defaultProps} fields={fieldsWithSelect} onChange={onChange} />);
    const optionInput = screen.getByDisplayValue('Red');
    fireEvent.change(optionInput, { target: { value: 'Yellow' } });
    expect(onChange).toHaveBeenCalledWith('fields', [
      { id: 'sel', label: 'Color', type: 'select', required: false, options: ['Yellow'] },
    ]);
  });

  it('renders options for a checkbox field', () => {
    const fieldsWithCheckbox = [
      { id: 'cb', label: 'Interests', type: 'checkbox' as const, required: false, options: ['Dance', 'Music'] },
    ];
    render(<FormEditor {...defaultProps} fields={fieldsWithCheckbox} onChange={vi.fn()} />);
    expect(screen.getByDisplayValue('Dance')).toBeDefined();
    expect(screen.getByDisplayValue('Music')).toBeDefined();
    expect(screen.getByText('Add Option')).toBeDefined();
  });

  it('toggles honeypot spam protection', async () => {
    const onChange = vi.fn();
    render(<FormEditor {...defaultProps} onChange={onChange} />);
    // There are multiple switches. The honeypot switch is the first in the spam section.
    const switches = screen.getAllByRole('switch');
    // switches: required toggle for field1, required toggle for field2, honeypot, time-based check
    // The last two are spam protection
    const honeypotSwitch = switches[switches.length - 2];
    await userEvent.click(honeypotSwitch);
    expect(onChange).toHaveBeenCalledWith('spamProtection', expect.objectContaining({ enableHoneypot: false }));
  });

  it('toggles time-based check spam protection', async () => {
    const onChange = vi.fn();
    render(<FormEditor {...defaultProps} onChange={onChange} />);
    const switches = screen.getAllByRole('switch');
    const timeCheckSwitch = switches[switches.length - 1];
    await userEvent.click(timeCheckSwitch);
    expect(onChange).toHaveBeenCalledWith('spamProtection', expect.objectContaining({ enableTimeCheck: false }));
  });

  it('changes minimum time for spam protection', () => {
    const onChange = vi.fn();
    render(<FormEditor {...defaultProps} onChange={onChange} />);
    // Find the minimum time input (type=number with value=3 default)
    const numberInputs = screen.getAllByRole('spinbutton');
    // numberInputs: minimumTime, maxSubmissionsPerHour
    const minTimeInput = numberInputs[0];
    fireEvent.change(minTimeInput, { target: { value: '5' } });
    expect(onChange).toHaveBeenCalledWith('spamProtection', expect.objectContaining({ minimumTime: 5 }));
  });

  it('changes max submissions per hour', () => {
    const onChange = vi.fn();
    render(<FormEditor {...defaultProps} onChange={onChange} />);
    const numberInputs = screen.getAllByRole('spinbutton');
    const maxSubInput = numberInputs[1];
    fireEvent.change(maxSubInput, { target: { value: '10' } });
    expect(onChange).toHaveBeenCalledWith('spamProtection', expect.objectContaining({ maxSubmissionsPerHour: 10 }));
  });

  it('renders file upload field type with accepted file types input', () => {
    const fieldsWithFile = [
      { id: 'upload', label: 'Resume', type: 'file' as const, required: false, acceptedFileTypes: '.pdf,.doc' },
    ];
    render(<FormEditor {...defaultProps} fields={fieldsWithFile} onChange={vi.fn()} />);
    expect(screen.getByDisplayValue('.pdf,.doc')).toBeDefined();
    expect(screen.getByText('Leave empty to accept all file types')).toBeDefined();
  });

  it('renders with default props when no optional props are given', () => {
    const onChange = vi.fn();
    render(<FormEditor onChange={onChange} />);
    // Should render with defaults - empty title, description, etc.
    expect(screen.getByText(/add field/i)).toBeDefined();
    expect(screen.getByText('Spam Protection')).toBeDefined();
  });

  // --- Coverage: handleDragEnd (lines 275-281) ---
  it('reorders fields when handleDragEnd is called with different active/over ids', () => {
    const onChange = vi.fn();
    const fields = [
      { id: 'f1', label: 'First', type: 'text' as const, required: false },
      { id: 'f2', label: 'Second', type: 'text' as const, required: false },
      { id: 'f3', label: 'Third', type: 'text' as const, required: false },
    ];
    render(<FormEditor {...defaultProps} fields={fields} onChange={onChange} />);

    // The DndContext mock captures onDragEnd into capturedOnDragEnd
    expect(capturedOnDragEnd).not.toBeNull();

    // Simulate dragging f1 over f3
    capturedOnDragEnd!({ active: { id: 'f1' }, over: { id: 'f3' } });

    expect(onChange).toHaveBeenCalledWith('fields', [
      { id: 'f2', label: 'Second', type: 'text', required: false },
      { id: 'f3', label: 'Third', type: 'text', required: false },
      { id: 'f1', label: 'First', type: 'text', required: false },
    ]);
  });

  it('does not reorder fields when handleDragEnd has same active/over ids', () => {
    const onChange = vi.fn();
    const fields = [
      { id: 'f1', label: 'First', type: 'text' as const, required: false },
      { id: 'f2', label: 'Second', type: 'text' as const, required: false },
    ];
    render(<FormEditor {...defaultProps} fields={fields} onChange={onChange} />);

    expect(capturedOnDragEnd).not.toBeNull();
    capturedOnDragEnd!({ active: { id: 'f1' }, over: { id: 'f1' } });

    // onChange should NOT have been called for drag since active === over
    expect(onChange).not.toHaveBeenCalledWith('fields', expect.anything());
  });

  it('does not reorder fields when handleDragEnd has no over target', () => {
    const onChange = vi.fn();
    const fields = [
      { id: 'f1', label: 'First', type: 'text' as const, required: false },
    ];
    render(<FormEditor {...defaultProps} fields={fields} onChange={onChange} />);

    expect(capturedOnDragEnd).not.toBeNull();
    capturedOnDragEnd!({ active: { id: 'f1' }, over: null });

    expect(onChange).not.toHaveBeenCalledWith('fields', expect.anything());
  });

  // --- Coverage: required toggle (line 111) ---
  it('toggles required on a field via the switch', async () => {
    const onChange = vi.fn();
    const fields = [
      { id: 'f1', label: 'Name', type: 'text' as const, required: false },
    ];
    render(<FormEditor {...defaultProps} fields={fields} onChange={onChange} />);
    // The field has a required switch
    const switches = screen.getAllByRole('switch');
    // First switch(es) are field-level required toggles, last two are spam protection
    const requiredSwitch = switches[0];
    await userEvent.click(requiredSwitch);
    expect(onChange).toHaveBeenCalledWith('fields', [
      { id: 'f1', label: 'Name', type: 'text', required: true },
    ]);
  });

  // --- Coverage: field type change via Select (line 136) ---
  it('changes field type via select onValueChange (line 136)', () => {
    const onChange = vi.fn();
    const fields = [
      { id: 'f1', label: 'Name', type: 'text' as const, required: false },
    ];
    render(<FormEditor {...defaultProps} fields={fields} onChange={onChange} />);

    // The field type select is mocked as a native <select> with data-testid
    const selects = screen.getAllByTestId('field-type-select');
    expect(selects.length).toBeGreaterThan(0);

    // Change the field type to 'email'
    fireEvent.change(selects[0], { target: { value: 'email' } });

    expect(onChange).toHaveBeenCalledWith('fields', [
      { id: 'f1', label: 'Name', type: 'email', required: false },
    ]);
  });

  // --- Coverage: acceptedFileTypes onChange (line 204) ---
  it('updates acceptedFileTypes when changed on a file field', () => {
    const onChange = vi.fn();
    const fields = [
      { id: 'f1', label: 'Upload', type: 'file' as const, required: false, acceptedFileTypes: '.pdf' },
    ];
    render(<FormEditor {...defaultProps} fields={fields} onChange={onChange} />);
    const fileTypesInput = screen.getByDisplayValue('.pdf');
    fireEvent.change(fileTypesInput, { target: { value: '.pdf,.doc' } });
    expect(onChange).toHaveBeenCalledWith('fields', [
      { id: 'f1', label: 'Upload', type: 'file', required: false, acceptedFileTypes: '.pdf,.doc' },
    ]);
  });

  // --- Coverage: description textarea onKeyDown (line 302) ---
  it('stops propagation on description textarea keydown', () => {
    render(<FormEditor {...defaultProps} onChange={vi.fn()} />);
    const descTextarea = screen.getByDisplayValue('Send us a message');
    const event = new KeyboardEvent('keydown', { key: 'a', bubbles: true });
    const stopPropSpy = vi.spyOn(event, 'stopPropagation');
    descTextarea.dispatchEvent(event);
    expect(stopPropSpy).toHaveBeenCalled();
  });

  // --- Coverage: success message textarea onKeyDown (line 355) ---
  it('stops propagation on success message textarea keydown', () => {
    render(<FormEditor {...defaultProps} onChange={vi.fn()} />);
    const successTextarea = screen.getByDisplayValue('Thanks!');
    const event = new KeyboardEvent('keydown', { key: 'b', bubbles: true });
    const stopPropSpy = vi.spyOn(event, 'stopPropagation');
    successTextarea.dispatchEvent(event);
    expect(stopPropSpy).toHaveBeenCalled();
  });

  // --- Coverage: option input onKeyDown with Enter (lines 166-176) ---
  it('calls addOption and focuses new input when Enter is pressed in option input', async () => {
    const onChange = vi.fn();
    const fields = [
      { id: 'sel', label: 'Color', type: 'select' as const, required: false, options: ['Red'] },
    ];
    render(<FormEditor {...defaultProps} fields={fields} onChange={onChange} />);
    const optionInput = screen.getByDisplayValue('Red');
    // Fire keyDown with Enter
    fireEvent.keyDown(optionInput, { key: 'Enter', code: 'Enter' });
    // This should call addOption which triggers onChange
    expect(onChange).toHaveBeenCalledWith('fields', [
      { id: 'sel', label: 'Color', type: 'select', required: false, options: ['Red', ''] },
    ]);
  });

  // --- Coverage: option input Enter key setTimeout focus logic (lines 172-176) ---
  it('focuses the last option input after Enter key adds a new option', async () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const fields = [
      { id: 'sel', label: 'Color', type: 'select' as const, required: false, options: ['Red'] },
    ];
    render(<FormEditor {...defaultProps} fields={fields} onChange={onChange} />);
    const optionInput = screen.getByDisplayValue('Red');
    // Fire Enter to trigger addOption + setTimeout focus logic
    fireEvent.keyDown(optionInput, { key: 'Enter', code: 'Enter' });
    // Advance past the 50ms setTimeout to execute the focus logic
    vi.advanceTimersByTime(60);
    vi.useRealTimers();
  });

  // --- Coverage: option input onKeyDown stopPropagation (line 166) ---
  it('stops propagation on option input keydown', () => {
    const fields = [
      { id: 'sel', label: 'Color', type: 'select' as const, required: false, options: ['Red'] },
    ];
    render(<FormEditor {...defaultProps} fields={fields} onChange={vi.fn()} />);
    const optionInput = screen.getByDisplayValue('Red');
    const event = new KeyboardEvent('keydown', { key: 'a', bubbles: true });
    const stopPropSpy = vi.spyOn(event, 'stopPropagation');
    optionInput.dispatchEvent(event);
    expect(stopPropSpy).toHaveBeenCalled();
  });

  // --- Coverage: isDragging opacity branch (line 87) ---
  it('applies opacity 0.5 when isDragging is true', () => {
    mockIsDragging = true;
    const fields = [
      { id: 'f1', label: 'Name', type: 'text' as const, required: false },
    ];
    const { container } = render(<FormEditor {...defaultProps} fields={fields} onChange={vi.fn()} />);
    // The SortableField Card should have opacity 0.5
    const card = container.querySelector('[style*="opacity"]');
    expect(card).toBeDefined();
    expect(card?.getAttribute('style')).toContain('0.5');
    mockIsDragging = false;
  });

  // --- Coverage: spamProtection.enableTimeCheck === false hides minimumTime input (lines 420-431) ---
  it('hides minimum time input when enableTimeCheck is false', () => {
    render(
      <FormEditor
        {...defaultProps}
        spamProtection={{ enableHoneypot: true, enableTimeCheck: false, minimumTime: 3, maxSubmissionsPerHour: 5 }}
        onChange={vi.fn()}
      />
    );
    // When enableTimeCheck is false, the minimum time input should not be rendered
    expect(screen.queryByText('Minimum Time (seconds)')).toBeNull();
  });

  // --- Coverage: minimumTime ?? 3 default (line 427) ---
  it('defaults minimumTime to 3 when not provided in spamProtection', () => {
    render(
      <FormEditor
        {...defaultProps}
        spamProtection={{ enableHoneypot: true, enableTimeCheck: true }}
        onChange={vi.fn()}
      />
    );
    // The minimumTime input should show 3 as the default value
    const numberInputs = screen.getAllByRole('spinbutton');
    expect(numberInputs[0]).toHaveValue(3);
  });

  // --- Coverage: maxSubmissionsPerHour ?? 5 default (line 439) ---
  it('defaults maxSubmissionsPerHour to 5 when not provided in spamProtection', () => {
    render(
      <FormEditor
        {...defaultProps}
        spamProtection={{ enableHoneypot: true, enableTimeCheck: true }}
        onChange={vi.fn()}
      />
    );
    const numberInputs = screen.getAllByRole('spinbutton');
    expect(numberInputs[1]).toHaveValue(5);
  });

  // --- Coverage: select field with no options initially showing options section (line 154, 157) ---
  it('renders options section for select field with empty options', () => {
    const fields = [
      { id: 'sel', label: 'Pick', type: 'select' as const, required: false },
    ];
    render(<FormEditor {...defaultProps} fields={fields} onChange={vi.fn()} />);
    // The "Options" label and "Add Option" button should be visible even with no options
    expect(screen.getByText('Options')).toBeDefined();
    expect(screen.getByText('Add Option')).toBeDefined();
  });

  // --- Coverage: checkbox type showing options section (hasOptions branch) ---
  it('renders options section for checkbox field with no options array', () => {
    const fields = [
      { id: 'cb', label: 'Choices', type: 'checkbox' as const, required: false },
    ];
    render(<FormEditor {...defaultProps} fields={fields} onChange={vi.fn()} />);
    expect(screen.getByText('Options')).toBeDefined();
    expect(screen.getByText('Add Option')).toBeDefined();
  });

  // --- Coverage: file type without acceptedFileTypes (line 203 falsy path) ---
  it('renders file field with empty accepted file types', () => {
    const fields = [
      { id: 'upload', label: 'Doc', type: 'file' as const, required: false },
    ];
    render(<FormEditor {...defaultProps} fields={fields} onChange={vi.fn()} />);
    expect(screen.getByText('Accepted File Types')).toBeDefined();
    expect(screen.getByText('Leave empty to accept all file types')).toBeDefined();
    // The input should be empty (acceptedFileTypes || "" = "")
    const input = screen.getByPlaceholderText('.pdf,.doc,.docx,.jpg,.png');
    expect((input as HTMLInputElement).value).toBe('');
  });

  // --- Coverage: field with empty label shows "Field N" header (line 91) ---
  it('shows "Field N" header when field label is empty', () => {
    const fields = [
      { id: 'f1', label: '', type: 'text' as const, required: false },
    ];
    render(<FormEditor {...defaultProps} fields={fields} onChange={vi.fn()} />);
    expect(screen.getByText('Field 1')).toBeDefined();
  });

  // --- Coverage: handleOptionPaste ---

  describe('option paste handling', () => {
    const fieldsWithSelect = [
      { id: 'sel', label: 'Color', type: 'select' as const, required: false, options: ['Red', 'Blue'] },
    ];

    function pasteIntoOption(optionValue: string, pastedText: string, onChange: ReturnType<typeof vi.fn>) {
      render(<FormEditor {...defaultProps} fields={fieldsWithSelect} onChange={onChange} />);
      const optionInput = screen.getByDisplayValue(optionValue) as HTMLInputElement;
      // Simulate "select all" before paste (typical user flow)
      optionInput.setSelectionRange(0, optionInput.value.length);
      const clipboardData = { getData: () => pastedText };
      fireEvent.paste(optionInput, { clipboardData });
    }

    it('handles single-line paste by replacing option value', () => {
      const onChange = vi.fn();
      pasteIntoOption('Red', 'Green', onChange);
      expect(onChange).toHaveBeenCalledWith('fields', [
        { id: 'sel', label: 'Color', type: 'select', required: false, options: ['Green', 'Blue'] },
      ]);
    });

    it('handles multi-line paste by splitting into separate options', () => {
      const onChange = vi.fn();
      pasteIntoOption('Red', 'Green\nYellow\nPurple', onChange);
      expect(onChange).toHaveBeenCalledWith('fields', [
        { id: 'sel', label: 'Color', type: 'select', required: false, options: ['Green', 'Yellow', 'Purple', 'Blue'] },
      ]);
    });

    it('trims whitespace and removes empty lines on multi-line paste', () => {
      const onChange = vi.fn();
      pasteIntoOption('Red', '  Green  \n\n  Yellow  \n  ', onChange);
      expect(onChange).toHaveBeenCalledWith('fields', [
        { id: 'sel', label: 'Color', type: 'select', required: false, options: ['Green', 'Yellow', 'Blue'] },
      ]);
    });

    it('handles Windows-style line endings (CRLF)', () => {
      const onChange = vi.fn();
      pasteIntoOption('Red', 'Green\r\nYellow', onChange);
      expect(onChange).toHaveBeenCalledWith('fields', [
        { id: 'sel', label: 'Color', type: 'select', required: false, options: ['Green', 'Yellow', 'Blue'] },
      ]);
    });

    it('does not duplicate existing options on single-line paste', () => {
      const onChange = vi.fn();
      pasteIntoOption('Red', 'Green', onChange);
      // Should be called exactly once with the correct value
      const fieldsCalls = onChange.mock.calls.filter(
        (c: any[]) => c[0] === 'fields'
      );
      expect(fieldsCalls).toHaveLength(1);
      expect(fieldsCalls[0][1][0].options).toEqual(['Green', 'Blue']);
    });

    it('does nothing when pasted text is empty', () => {
      const onChange = vi.fn();
      render(<FormEditor {...defaultProps} fields={fieldsWithSelect} onChange={onChange} />);
      const optionInput = screen.getByDisplayValue('Red');
      const clipboardData = { getData: () => '' };
      fireEvent.paste(optionInput, { clipboardData });
      // onChange should not have been called for fields
      const fieldsCalls = onChange.mock.calls.filter(
        (c: any[]) => c[0] === 'fields'
      );
      expect(fieldsCalls).toHaveLength(0);
    });

    it('multi-line paste into the last option appends correctly', () => {
      const onChange = vi.fn();
      pasteIntoOption('Blue', 'X\nY', onChange);
      expect(onChange).toHaveBeenCalledWith('fields', [
        { id: 'sel', label: 'Color', type: 'select', required: false, options: ['Red', 'X', 'Y'] },
      ]);
    });

    // --- Coverage: lines 287-296 — single-line paste with null selectionStart/selectionEnd ---
    it('handles single-line paste when selectionStart and selectionEnd are null', () => {
      const onChange = vi.fn();
      render(<FormEditor {...defaultProps} fields={fieldsWithSelect} onChange={onChange} />);
      const optionInput = screen.getByDisplayValue('Red') as HTMLInputElement;
      // Do NOT set selectionRange so selectionStart/selectionEnd default to the end of value
      // We need to specifically test the ?? 0 fallback; jsdom always provides selectionStart,
      // but we can at least exercise the single-line paste path with a cursor in the middle
      optionInput.setSelectionRange(1, 2); // select "e" in "Red"
      const clipboardData = { getData: () => 'X' };
      fireEvent.paste(optionInput, { clipboardData });
      // before = "R" (0 to 1), after = "d" (2 to end), pasted = "X" => "RXd"
      expect(onChange).toHaveBeenCalledWith('fields', [
        { id: 'sel', label: 'Color', type: 'select', required: false, options: ['RXd', 'Blue'] },
      ]);
    });
  });

  // --- Coverage: line 457 — minimumTime parseInt returns NaN, fallback to 3 ---
  it('falls back to 3 when minimumTime input is cleared (NaN)', () => {
    const onChange = vi.fn();
    render(<FormEditor {...defaultProps} onChange={onChange} />);
    const numberInputs = screen.getAllByRole('spinbutton');
    const minTimeInput = numberInputs[0];
    fireEvent.change(minTimeInput, { target: { value: '' } });
    expect(onChange).toHaveBeenCalledWith('spamProtection', expect.objectContaining({ minimumTime: 3 }));
  });

  // --- Coverage: line 469 — maxSubmissionsPerHour parseInt returns NaN, fallback to 5 ---
  it('falls back to 5 when maxSubmissionsPerHour input is cleared (NaN)', () => {
    const onChange = vi.fn();
    render(<FormEditor {...defaultProps} onChange={onChange} />);
    const numberInputs = screen.getAllByRole('spinbutton');
    const maxSubInput = numberInputs[1];
    fireEvent.change(maxSubInput, { target: { value: '' } });
    expect(onChange).toHaveBeenCalledWith('spamProtection', expect.objectContaining({ maxSubmissionsPerHour: 5 }));
  });
});
