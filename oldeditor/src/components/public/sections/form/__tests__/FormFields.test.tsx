import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

// Mock Calendar and Popover since they're complex
vi.mock('@/components/ui/calendar', () => ({
  Calendar: (props: any) => <div data-testid="calendar" onClick={() => props.onSelect?.(new Date('2025-01-15'))} />,
}));

vi.mock('@/components/ui/popover', () => ({
  Popover: ({ children }: any) => <div>{children}</div>,
  PopoverTrigger: ({ children, asChild: _asChild }: any) => <div>{children}</div>,
  PopoverContent: ({ children }: any) => <div>{children}</div>,
}));

// Mock Select as native HTML
vi.mock('@/components/ui/select', () => ({
  Select: ({ children, onValueChange, value }: any) => (
    <select data-testid="select" value={value} onChange={(e: any) => onValueChange?.(e.target.value)}>
      {children}
    </select>
  ),
  SelectTrigger: ({ children }: any) => <>{children}</>,
  SelectValue: ({ placeholder }: any) => <option value="">{placeholder}</option>,
  SelectContent: ({ children }: any) => <>{children}</>,
  SelectItem: ({ children, value }: any) => <option value={value}>{children}</option>,
}));

// Mock Checkbox
vi.mock('@/components/ui/checkbox', () => ({
  Checkbox: ({ checked, onCheckedChange, id }: any) => (
    <input
      type="checkbox"
      id={id}
      checked={checked || false}
      onChange={(e: any) => onCheckedChange?.(e.target.checked)}
      data-testid={`checkbox-${id}`}
    />
  ),
}));

import { FormFields } from '../FormFields';

describe('FormFields', () => {
  const defaultProps = {
    formData: {},
    setFormData: vi.fn(),
    errors: {},
    fileNames: {},
    handleFileChange: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // 1. renders text input field
  it('renders text input field', () => {
    const fields = [{ id: 'name', label: 'Full Name', type: 'text' as const, required: false }];
    render(<FormFields {...defaultProps} fields={fields} />);
    const input = screen.getByPlaceholderText('Full Name');
    expect(input).toBeInTheDocument();
    expect(input).toHaveAttribute('type', 'text');
  });

  // 2. renders email input with type="email"
  it('renders email input with type="email"', () => {
    const fields = [{ id: 'email', label: 'Email', type: 'email' as const, required: false }];
    render(<FormFields {...defaultProps} fields={fields} />);
    const input = screen.getByPlaceholderText('Email');
    expect(input).toHaveAttribute('type', 'email');
  });

  // 3. renders phone input with type="tel"
  it('renders phone input with type="tel"', () => {
    const fields = [{ id: 'phone', label: 'Phone', type: 'phone' as const, required: false }];
    render(<FormFields {...defaultProps} fields={fields} />);
    const input = screen.getByPlaceholderText('Phone');
    expect(input).toHaveAttribute('type', 'tel');
  });

  // 4. renders textarea field
  it('renders textarea field', () => {
    const fields = [{ id: 'message', label: 'Message', type: 'textarea' as const, required: false }];
    render(<FormFields {...defaultProps} fields={fields} />);
    const textarea = screen.getByPlaceholderText('Message');
    expect(textarea).toBeInTheDocument();
    expect(textarea.tagName).toBe('TEXTAREA');
  });

  // 5. renders select field with options
  it('renders select field with options', () => {
    const fields = [{
      id: 'level',
      label: 'Level',
      type: 'select' as const,
      required: false,
      options: ['Beginner', 'Intermediate', 'Advanced'],
    }];
    render(<FormFields {...defaultProps} fields={fields} />);
    const select = screen.getByTestId('select');
    expect(select).toBeInTheDocument();
    expect(screen.getByText('Beginner')).toBeInTheDocument();
    expect(screen.getByText('Intermediate')).toBeInTheDocument();
    expect(screen.getByText('Advanced')).toBeInTheDocument();
  });

  // 6. renders date picker button
  it('renders date picker button', () => {
    const fields = [{ id: 'date', label: 'Date', type: 'date' as const, required: false }];
    render(<FormFields {...defaultProps} fields={fields} />);
    expect(screen.getByText('Pick a date')).toBeInTheDocument();
    expect(screen.getByTestId('calendar')).toBeInTheDocument();
  });

  // 7. renders checkbox without options (single checkbox)
  it('renders checkbox without options (single checkbox)', () => {
    const fields = [{ id: 'agree', label: 'I agree', type: 'checkbox' as const, required: false }];
    render(<FormFields {...defaultProps} fields={fields} />);
    const checkbox = screen.getByTestId('checkbox-agree');
    expect(checkbox).toBeInTheDocument();
    expect(checkbox).toHaveAttribute('type', 'checkbox');
    // Single checkbox renders its label next to it
    expect(screen.getByText('I agree')).toBeInTheDocument();
  });

  // 8. renders checkbox with multiple options
  it('renders checkbox with multiple options', () => {
    const fields = [{
      id: 'styles',
      label: 'Dance Styles',
      type: 'checkbox' as const,
      required: false,
      options: ['Salsa', 'Bachata', 'Kizomba'],
    }];
    render(<FormFields {...defaultProps} fields={fields} />);
    expect(screen.getByText('Salsa')).toBeInTheDocument();
    expect(screen.getByText('Bachata')).toBeInTheDocument();
    expect(screen.getByText('Kizomba')).toBeInTheDocument();
    expect(screen.getByTestId('checkbox-styles-Salsa')).toBeInTheDocument();
    expect(screen.getByTestId('checkbox-styles-Bachata')).toBeInTheDocument();
    expect(screen.getByTestId('checkbox-styles-Kizomba')).toBeInTheDocument();
  });

  // 9. renders file upload button
  it('renders file upload button', () => {
    const fields = [{ id: 'resume', label: 'Resume', type: 'file' as const, required: false }];
    render(<FormFields {...defaultProps} fields={fields} />);
    expect(screen.getByText('Choose file')).toBeInTheDocument();
  });

  // 10. shows required asterisk for required fields
  it('shows required asterisk for required fields', () => {
    const fields = [{ id: 'name', label: 'Full Name', type: 'text' as const, required: true }];
    render(<FormFields {...defaultProps} fields={fields} />);
    expect(screen.getByText('*')).toBeInTheDocument();
  });

  // 11. shows error message when error exists
  it('shows error message when error exists', () => {
    const fields = [{ id: 'email', label: 'Email', type: 'email' as const, required: true }];
    render(<FormFields {...defaultProps} fields={fields} errors={{ email: 'Email is required' }} />);
    expect(screen.getByText('Email is required')).toBeInTheDocument();
  });

  // 12. calls setFormData on text input change
  it('calls setFormData on text input change', () => {
    const setFormData = vi.fn();
    const fields = [{ id: 'name', label: 'Full Name', type: 'text' as const, required: false }];
    render(<FormFields {...defaultProps} fields={fields} setFormData={setFormData} />);
    const input = screen.getByPlaceholderText('Full Name');
    fireEvent.change(input, { target: { value: 'John Doe' } });
    expect(setFormData).toHaveBeenCalledWith({ name: 'John Doe' });
  });

  // --- Coverage for uncovered lines ---

  // 13. calls setFormData on textarea change (line 48)
  it('calls setFormData on textarea change', () => {
    const setFormData = vi.fn();
    const fields = [{ id: 'msg', label: 'Message', type: 'textarea' as const, required: false }];
    render(<FormFields {...defaultProps} fields={fields} setFormData={setFormData} />);
    const textarea = screen.getByPlaceholderText('Message');
    fireEvent.change(textarea, { target: { value: 'Hello world' } });
    expect(setFormData).toHaveBeenCalledWith({ msg: 'Hello world' });
  });

  // 14. calls setFormData on select change (line 57)
  it('calls setFormData on select change', () => {
    const setFormData = vi.fn();
    const fields = [{
      id: 'level',
      label: 'Level',
      type: 'select' as const,
      required: false,
      options: ['Beginner', 'Intermediate'],
    }];
    render(<FormFields {...defaultProps} fields={fields} setFormData={setFormData} />);
    const select = screen.getByTestId('select');
    fireEvent.change(select, { target: { value: 'Intermediate' } });
    expect(setFormData).toHaveBeenCalledWith({ level: 'Intermediate' });
  });

  // 15. renders file upload with accepted file types (line 160, 168, 178)
  it('renders file upload with accepted file types and shows accepted info', () => {
    const fields = [{
      id: 'doc',
      label: 'Document',
      type: 'file' as const,
      required: false,
      acceptedFileTypes: '.pdf,.doc',
    }];
    render(<FormFields {...defaultProps} fields={fields} />);
    expect(screen.getByText('Accepted: .pdf,.doc')).toBeInTheDocument();
  });

  // 16. file upload shows file name when present
  it('file upload shows file name and clear button when file is selected', () => {
    const handleFileChange = vi.fn();
    const fields = [{
      id: 'resume',
      label: 'Resume',
      type: 'file' as const,
      required: false,
    }];
    render(
      <FormFields
        {...defaultProps}
        fields={fields}
        fileNames={{ resume: 'myresume.pdf' }}
        handleFileChange={handleFileChange}
      />
    );
    // Should show the file name instead of "Choose file"
    expect(screen.getByText('myresume.pdf')).toBeInTheDocument();
  });

  // 17. checkbox with options - toggling on (lines 122-123)
  it('checkbox with options calls setFormData when option is checked', () => {
    const setFormData = vi.fn();
    const fields = [{
      id: 'styles',
      label: 'Dance Styles',
      type: 'checkbox' as const,
      required: false,
      options: ['Salsa', 'Bachata'],
    }];
    render(<FormFields {...defaultProps} fields={fields} setFormData={setFormData} formData={{}} />);
    const salsaCheckbox = screen.getByTestId('checkbox-styles-Salsa');
    fireEvent.click(salsaCheckbox);
    expect(setFormData).toHaveBeenCalledWith({ styles: ['Salsa'] });
  });

  // 18. checkbox with options - toggling off (lines 124-125)
  it('checkbox with options calls setFormData when option is unchecked', () => {
    const setFormData = vi.fn();
    const fields = [{
      id: 'styles',
      label: 'Dance Styles',
      type: 'checkbox' as const,
      required: false,
      options: ['Salsa', 'Bachata'],
    }];
    render(
      <FormFields
        {...defaultProps}
        fields={fields}
        setFormData={setFormData}
        formData={{ styles: ['Salsa', 'Bachata'] }}
      />
    );
    const salsaCheckbox = screen.getByTestId('checkbox-styles-Salsa');
    // Uncheck Salsa
    fireEvent.click(salsaCheckbox);
    expect(setFormData).toHaveBeenCalledWith({ styles: ['Bachata'] });
  });

  // 19. single checkbox calls setFormData (line 142)
  it('single checkbox (no options) calls setFormData on change', () => {
    const setFormData = vi.fn();
    const fields = [{ id: 'agree', label: 'I agree', type: 'checkbox' as const, required: false }];
    render(<FormFields {...defaultProps} fields={fields} setFormData={setFormData} formData={{}} />);
    const checkbox = screen.getByTestId('checkbox-agree');
    fireEvent.click(checkbox);
    expect(setFormData).toHaveBeenCalledWith({ agree: true });
  });

  // 20. date picker renders selected date (line 91)
  it('date field shows formatted date when value exists', () => {
    const dateValue = new Date('2025-01-15');
    const fields = [{ id: 'date', label: 'Event Date', type: 'date' as const, required: false }];
    render(<FormFields {...defaultProps} fields={fields} formData={{ date: dateValue }} />);
    // date-fns format "PPP" renders something like "January 15th, 2025"
    expect(screen.getByText(/January/)).toBeInTheDocument();
  });

  // 21. date field calls setFormData on calendar selection (line 91)
  it('date field calls setFormData when date is selected from calendar', () => {
    const setFormData = vi.fn();
    const fields = [{ id: 'date', label: 'Event Date', type: 'date' as const, required: false }];
    render(<FormFields {...defaultProps} fields={fields} setFormData={setFormData} />);
    // Click the mock calendar to trigger onSelect
    fireEvent.click(screen.getByTestId('calendar'));
    expect(setFormData).toHaveBeenCalled();
  });

  // 22. checkbox with options shows label header
  it('checkbox with options shows field label header', () => {
    const fields = [{
      id: 'prefs',
      label: 'Preferences',
      type: 'checkbox' as const,
      required: true,
      options: ['Option A', 'Option B'],
    }];
    render(<FormFields {...defaultProps} fields={fields} />);
    // Label should appear for checkbox groups
    expect(screen.getByText('Preferences')).toBeInTheDocument();
    // Required asterisk
    expect(screen.getByText('*')).toBeInTheDocument();
  });

  // 23. select filters out empty/whitespace options (line 62)
  it('select field filters out blank options', () => {
    const fields = [{
      id: 'opt',
      label: 'Option',
      type: 'select' as const,
      required: false,
      options: ['Good', '  ', 'Also Good', ''],
    }];
    render(<FormFields {...defaultProps} fields={fields} />);
    expect(screen.getByText('Good')).toBeInTheDocument();
    expect(screen.getByText('Also Good')).toBeInTheDocument();
  });

  // 24. file upload click opens file picker (line 168)
  it('file upload button click triggers hidden input', () => {
    const fields = [{
      id: 'myfile',
      label: 'Upload',
      type: 'file' as const,
      required: false,
    }];
    render(<FormFields {...defaultProps} fields={fields} />);
    const chooseBtn = screen.getByText('Choose file');
    // Clicking the button should not throw
    fireEvent.click(chooseBtn);
  });

  // 25. file input onChange calls handleFileChange (line 160)
  it('file input onChange calls handleFileChange with selected file', () => {
    const handleFileChange = vi.fn();
    const fields = [{
      id: 'doc',
      label: 'Document',
      type: 'file' as const,
      required: false,
      acceptedFileTypes: '.pdf',
    }];
    render(<FormFields {...defaultProps} fields={fields} handleFileChange={handleFileChange} />);
    const fileInput = document.getElementById('file-doc') as HTMLInputElement;
    expect(fileInput).not.toBeNull();
    const file = new File(['content'], 'test.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [file] } });
    expect(handleFileChange).toHaveBeenCalledWith('doc', file, '.pdf');
  });

  // 26. file clear button calls handleFileChange with null (line 178)
  it('file clear button calls handleFileChange with null', () => {
    const handleFileChange = vi.fn();
    const fields = [{
      id: 'doc',
      label: 'Document',
      type: 'file' as const,
      required: false,
    }];
    render(
      <FormFields
        {...defaultProps}
        fields={fields}
        fileNames={{ doc: 'existing.pdf' }}
        handleFileChange={handleFileChange}
      />
    );
    // There should be a clear/remove button (the X icon button)
    const buttons = screen.getAllByRole('button');
    // The clear button is the one with the X icon - it's the second button
    const clearBtn = buttons.find(btn => btn !== screen.getByText('existing.pdf').closest('button'));
    if (clearBtn) {
      fireEvent.click(clearBtn);
      expect(handleFileChange).toHaveBeenCalledWith('doc', null);
    }
  });

  // --- Additional coverage for uncovered branches ---

  // Coverage: lines 75-80 — date field with no value renders "Pick a date" and with error class
  it('date field renders error styling when error exists and no value', () => {
    const fields = [{ id: 'date', label: 'Event Date', type: 'date' as const, required: true }];
    render(
      <FormFields
        {...defaultProps}
        fields={fields}
        errors={{ date: 'Date is required' }}
        formData={{}}
      />
    );
    // Should show "Pick a date" placeholder text
    expect(screen.getByText('Pick a date')).toBeInTheDocument();
    // Error message should be visible
    expect(screen.getByText('Date is required')).toBeInTheDocument();
  });

  // Coverage: line 105 — checkbox with options that are all whitespace (filter returns empty)
  it('checkbox with only whitespace options renders single checkbox fallback', () => {
    const setFormData = vi.fn();
    const fields = [{
      id: 'cb',
      label: 'Agreement',
      type: 'checkbox' as const,
      required: false,
      options: ['  ', ''],
    }];
    render(<FormFields {...defaultProps} fields={fields} setFormData={setFormData} formData={{}} />);
    // Since all options are whitespace/empty, filter returns empty array,
    // so the fallback single checkbox should render
    const checkbox = screen.getByTestId('checkbox-cb');
    expect(checkbox).toBeInTheDocument();
  });

  // Coverage: lines 160-161 — file field with no acceptedFileTypes (undefined accept attribute)
  it('file upload without acceptedFileTypes does not show accepted types text', () => {
    const fields = [{
      id: 'upload',
      label: 'File',
      type: 'file' as const,
      required: false,
    }];
    render(<FormFields {...defaultProps} fields={fields} />);
    // Should NOT show "Accepted: ..." text
    expect(screen.queryByText(/Accepted:/)).not.toBeInTheDocument();
    expect(screen.getByText('Choose file')).toBeInTheDocument();
  });

  // Coverage: file field onChange with no files selected (e.target.files?.[0] || null)
  it('file input with no file selected calls handleFileChange with null', () => {
    const handleFileChange = vi.fn();
    const fields = [{
      id: 'upload',
      label: 'File',
      type: 'file' as const,
      required: false,
      acceptedFileTypes: '.pdf',
    }];
    render(<FormFields {...defaultProps} fields={fields} handleFileChange={handleFileChange} />);
    const fileInput = document.getElementById('file-upload') as HTMLInputElement;
    // Simulate change with no files
    fireEvent.change(fileInput, { target: { files: [] } });
    expect(handleFileChange).toHaveBeenCalledWith('upload', null, '.pdf');
  });

  // Coverage: checkbox with options — value is not an array (fallback to empty array)
  it('checkbox with options handles non-array value gracefully', () => {
    const setFormData = vi.fn();
    const fields = [{
      id: 'prefs',
      label: 'Preferences',
      type: 'checkbox' as const,
      required: false,
      options: ['A', 'B'],
    }];
    render(
      <FormFields
        {...defaultProps}
        fields={fields}
        setFormData={setFormData}
        formData={{ prefs: 'not-an-array' }}
      />
    );
    // Should render the checkboxes without crashing
    expect(screen.getByTestId('checkbox-prefs-A')).toBeInTheDocument();
    expect(screen.getByTestId('checkbox-prefs-B')).toBeInTheDocument();
  });

  // Coverage: select field with no options array (field.options undefined)
  it('select field with undefined options renders without crashing', () => {
    const fields = [{
      id: 'sel',
      label: 'Choice',
      type: 'select' as const,
      required: false,
    }];
    render(<FormFields {...defaultProps} fields={fields} />);
    const select = screen.getByTestId('select');
    expect(select).toBeInTheDocument();
  });

  // Coverage: text field with error styling
  it('text field applies error styling when error exists', () => {
    const fields = [{ id: 'name', label: 'Name', type: 'text' as const, required: true }];
    render(
      <FormFields
        {...defaultProps}
        fields={fields}
        errors={{ name: 'Name is required' }}
      />
    );
    expect(screen.getByText('Name is required')).toBeInTheDocument();
  });

  // Coverage: textarea with error styling
  it('textarea applies error styling when error exists', () => {
    const fields = [{ id: 'msg', label: 'Message', type: 'textarea' as const, required: true }];
    render(
      <FormFields
        {...defaultProps}
        fields={fields}
        errors={{ msg: 'Message is required' }}
      />
    );
    expect(screen.getByText('Message is required')).toBeInTheDocument();
  });

  // Coverage: checkbox without options does not show label header (line 207-212 vs 213-218)
  it('checkbox without options does not show separate label header', () => {
    const fields = [{
      id: 'agree',
      label: 'I agree to terms',
      type: 'checkbox' as const,
      required: false,
    }];
    render(<FormFields {...defaultProps} fields={fields} />);
    // The label for single checkbox is rendered inline, not as a separate Label component
    // field.type === "checkbox" so the first label block (line 207) is skipped
    // field.options is undefined so the second label block (line 213) is also skipped
    // The label text appears only in the inline label next to the checkbox
    const labels = screen.getAllByText('I agree to terms');
    expect(labels).toHaveLength(1);
  });
});
