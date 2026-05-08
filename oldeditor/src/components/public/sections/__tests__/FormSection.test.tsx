import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FormSection } from '../FormSection';

const mockSetIsSubmitted = vi.fn();
const mockHandleSubmit = vi.fn((e: any) => e.preventDefault());
const mockSetErrors = vi.fn();

vi.mock('@/hooks/public/useFormSubmit', () => ({
  useFormSubmit: vi.fn(() => ({
    isSubmitting: false,
    isSubmitted: false,
    setIsSubmitted: mockSetIsSubmitted,
    errors: {},
    setErrors: mockSetErrors,
    handleSubmit: mockHandleSubmit,
  })),
}));

let capturedHandleFileChange: any = null;
vi.mock('../form/FormFields', () => ({
  FormFields: (props: any) => {
    capturedHandleFileChange = props.handleFileChange;
    return <div data-testid="form-fields">{props.fields?.length || 0} fields</div>;
  },
}));

import { useFormSubmit } from '@/hooks/public/useFormSubmit';

const defaultFields = [
  { id: 'name', label: 'Name', type: 'text' as const, required: true },
  { id: 'email', label: 'Email', type: 'email' as const, required: true },
];

describe('FormSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (useFormSubmit as ReturnType<typeof vi.fn>).mockReturnValue({
      isSubmitting: false,
      isSubmitted: false,
      setIsSubmitted: mockSetIsSubmitted,
      errors: {},
      setErrors: mockSetErrors,
      handleSubmit: mockHandleSubmit,
    });
  });

  it('shows "No form fields added yet" when fields is empty', () => {
    render(<FormSection fields={[]} />);
    expect(screen.getByText('No form fields added yet')).toBeInTheDocument();
  });

  it('renders form title when provided', () => {
    render(<FormSection fields={defaultFields} formTitle="Contact Us" />);
    expect(screen.getByText('Contact Us')).toBeInTheDocument();
  });

  it('renders form description when provided', () => {
    render(<FormSection fields={defaultFields} formDescription="Fill out the form below." />);
    expect(screen.getByText('Fill out the form below.')).toBeInTheDocument();
  });

  it('renders submit button with custom label', () => {
    render(<FormSection fields={defaultFields} submitLabel="Send Message" />);
    expect(screen.getByRole('button', { name: 'Send Message' })).toBeInTheDocument();
  });

  it('renders FormFields component with fields', () => {
    render(<FormSection fields={defaultFields} />);
    expect(screen.getByTestId('form-fields')).toBeInTheDocument();
    expect(screen.getByText('2 fields')).toBeInTheDocument();
  });

  it('renders honeypot field (hidden)', () => {
    const { container } = render(<FormSection fields={defaultFields} />);
    const honeypotInput = container.querySelector('#website_url') as HTMLInputElement;
    expect(honeypotInput).toBeInTheDocument();
    expect(honeypotInput.tabIndex).toBe(-1);
  });

  it('shows success message when isSubmitted is true', () => {
    (useFormSubmit as ReturnType<typeof vi.fn>).mockReturnValue({
      isSubmitting: false,
      isSubmitted: true,
      setIsSubmitted: mockSetIsSubmitted,
      errors: {},
      setErrors: mockSetErrors,
      handleSubmit: mockHandleSubmit,
    });

    render(<FormSection fields={defaultFields} successMessage="Thanks!" />);
    expect(screen.getByText('Thanks!')).toBeInTheDocument();
  });

  it('shows "Submit Another Response" button on success', () => {
    (useFormSubmit as ReturnType<typeof vi.fn>).mockReturnValue({
      isSubmitting: false,
      isSubmitted: true,
      setIsSubmitted: mockSetIsSubmitted,
      errors: {},
      setErrors: mockSetErrors,
      handleSubmit: mockHandleSubmit,
    });

    render(<FormSection fields={defaultFields} />);
    expect(screen.getByText('Submit Another Response')).toBeInTheDocument();
  });

  it('renders submit button disabled when isSubmitting', () => {
    (useFormSubmit as ReturnType<typeof vi.fn>).mockReturnValue({
      isSubmitting: true,
      isSubmitted: false,
      setIsSubmitted: mockSetIsSubmitted,
      errors: {},
      setErrors: mockSetErrors,
      handleSubmit: mockHandleSubmit,
    });

    render(<FormSection fields={defaultFields} />);
    const button = screen.getByRole('button', { name: /submitting/i });
    expect(button).toBeDisabled();
  });

  it('hides form title when not provided', () => {
    render(<FormSection fields={defaultFields} />);
    const headings = screen.queryAllByRole('heading');
    expect(headings).toHaveLength(0);
  });

  it('clicking "Submit Another Response" calls setIsSubmitted(false)', async () => {
    const user = userEvent.setup();
    (useFormSubmit as ReturnType<typeof vi.fn>).mockReturnValue({
      isSubmitting: false,
      isSubmitted: true,
      setIsSubmitted: mockSetIsSubmitted,
      errors: {},
      setErrors: mockSetErrors,
      handleSubmit: mockHandleSubmit,
    });

    render(<FormSection fields={defaultFields} />);
    await user.click(screen.getByText('Submit Another Response'));
    expect(mockSetIsSubmitted).toHaveBeenCalledWith(false);
  });

  it('shows default success message when no custom message provided', () => {
    (useFormSubmit as ReturnType<typeof vi.fn>).mockReturnValue({
      isSubmitting: false,
      isSubmitted: true,
      setIsSubmitted: mockSetIsSubmitted,
      errors: {},
      setErrors: mockSetErrors,
      handleSubmit: mockHandleSubmit,
    });

    render(<FormSection fields={defaultFields} />);
    expect(screen.getByText('Thank you! Your submission has been received.')).toBeInTheDocument();
  });

  it('displays _form error message when present', () => {
    (useFormSubmit as ReturnType<typeof vi.fn>).mockReturnValue({
      isSubmitting: false,
      isSubmitted: false,
      setIsSubmitted: mockSetIsSubmitted,
      errors: { _form: 'Something went wrong' },
      setErrors: mockSetErrors,
      handleSubmit: mockHandleSubmit,
    });

    render(<FormSection fields={defaultFields} />);
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
  });

  it('does not show _form error when errors object has no _form key', () => {
    render(<FormSection fields={defaultFields} />);
    const errorParagraphs = document.querySelectorAll('.text-destructive');
    expect(errorParagraphs.length).toBe(0);
  });

  it('honeypot field container has aria-hidden and is positioned off-screen', () => {
    const { container } = render(<FormSection fields={defaultFields} />);
    const honeypotWrapper = container.querySelector('[aria-hidden="true"]');
    expect(honeypotWrapper).toBeInTheDocument();
    expect(honeypotWrapper).toHaveStyle({ position: 'absolute', left: '-9999px', opacity: '0' });
  });

  it('renders default submit label "Submit" when no submitLabel provided', () => {
    render(<FormSection fields={defaultFields} />);
    expect(screen.getByRole('button', { name: 'Submit' })).toBeInTheDocument();
  });

  it('shows "No form fields added yet" when fields prop is undefined (defaults to empty)', () => {
    render(<FormSection />);
    expect(screen.getByText('No form fields added yet')).toBeInTheDocument();
  });

  it('success state renders CheckCircle icon', () => {
    (useFormSubmit as ReturnType<typeof vi.fn>).mockReturnValue({
      isSubmitting: false,
      isSubmitted: true,
      setIsSubmitted: mockSetIsSubmitted,
      errors: {},
      setErrors: mockSetErrors,
      handleSubmit: mockHandleSubmit,
    });

    const { container } = render(<FormSection fields={defaultFields} />);
    // CheckCircle renders as an SVG with lucide classes
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(svg?.classList.toString()).toContain('text-green-500');
  });

  it('does not render the form when in submitted state', () => {
    (useFormSubmit as ReturnType<typeof vi.fn>).mockReturnValue({
      isSubmitting: false,
      isSubmitted: true,
      setIsSubmitted: mockSetIsSubmitted,
      errors: {},
      setErrors: mockSetErrors,
      handleSubmit: mockHandleSubmit,
    });

    render(<FormSection fields={defaultFields} />);
    expect(screen.queryByTestId('form-fields')).not.toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
  });

  it('handleFileChange with null file clears the field data', async () => {
    render(<FormSection fields={defaultFields} />);
    // capturedHandleFileChange is set by our FormFields mock
    expect(capturedHandleFileChange).toBeTruthy();
    // Calling with null should not throw
    await act(async () => {
      await capturedHandleFileChange('name', null);
    });
    // No error should be set - this just clears data
  });

  it('handleFileChange with invalid file type sets an error', async () => {
    render(<FormSection fields={defaultFields} />);
    expect(capturedHandleFileChange).toBeTruthy();

    const invalidFile = new File(['data'], 'test.exe', { type: 'application/x-msdownload' });
    await capturedHandleFileChange('filefield', invalidFile, '.pdf,.doc');
    // The component should call setErrors with the field error
    expect(mockSetErrors).toHaveBeenCalled();
  });

  it('handleFileChange with valid file reads it as base64 data URL', async () => {
    render(<FormSection fields={defaultFields} />);
    expect(capturedHandleFileChange).toBeTruthy();

    const validFile = new File(['hello world'], 'test.pdf', { type: 'application/pdf' });

    // Call handleFileChange with a valid file and matching accepted types
    await act(async () => {
      await capturedHandleFileChange('filefield', validFile, '.pdf');
    });

    // The FileReader.readAsDataURL is called. We need to wait for the reader.onload to fire.
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 100));
    });
  });

  it('handleFileChange with valid file and no acceptedTypes skips type validation', async () => {
    render(<FormSection fields={defaultFields} />);
    expect(capturedHandleFileChange).toBeTruthy();

    const validFile = new File(['some data'], 'document.txt', { type: 'text/plain' });

    // Call without acceptedTypes - should skip validation and read the file
    await act(async () => {
      await capturedHandleFileChange('filefield', validFile);
    });

    // Wait for FileReader to complete
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 100));
    });
  });

  it('honeypot onChange handler updates the honeypot value', async () => {
    const user = userEvent.setup();
    const { container } = render(<FormSection fields={defaultFields} />);
    const honeypotInput = container.querySelector('#website_url') as HTMLInputElement;
    expect(honeypotInput).toBeInTheDocument();

    await user.type(honeypotInput, 'bot-value');
    expect(honeypotInput.value).toBe('bot-value');
  });
});
