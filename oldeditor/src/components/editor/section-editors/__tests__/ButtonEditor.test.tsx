import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('@/components/ui/select', () => ({
  Select: ({ children, value, onValueChange }: any) => <select data-testid="select" value={value} onChange={(e: any) => onValueChange?.(e.target.value)}>{children}</select>,
  SelectTrigger: ({ children }: any) => <>{children}</>,
  SelectContent: ({ children }: any) => <>{children}</>,
  SelectItem: ({ children, value }: any) => <option value={value}>{children}</option>,
  SelectValue: ({ placeholder }: any) => <span>{placeholder}</span>,
}));

import { ButtonEditor } from '../ButtonEditor';

describe('ButtonEditor', () => {
  const defaultOnChange = vi.fn();

  const defaultProps = {
    onChange: defaultOnChange,
  };

  beforeEach(() => {
    defaultOnChange.mockClear();
  });

  it('renders button label input', () => {
    render(<ButtonEditor {...defaultProps} buttonLabel="Register Now" />);
    expect(screen.getByLabelText('Button Label')).toBeDefined();
    expect(screen.getByDisplayValue('Register Now')).toBeDefined();
  });

  it('calls onChange when button label changes', async () => {
    const user = userEvent.setup();
    render(<ButtonEditor {...defaultProps} buttonLabel="" />);
    const input = screen.getByLabelText('Button Label');
    await user.type(input, 'Click Me');
    expect(defaultOnChange).toHaveBeenCalledWith('buttonLabel', 'C');
    expect(defaultOnChange).toHaveBeenCalledWith('buttonLabel', expect.any(String));
  });

  it('renders action type select with default "url"', () => {
    render(<ButtonEditor {...defaultProps} />);
    expect(screen.getByText('Action Type')).toBeDefined();
    const selects = screen.getAllByTestId('select');
    const actionSelect = selects[0];
    expect(actionSelect).toHaveValue('url');
    expect(screen.getByText('Open URL')).toBeDefined();
    expect(screen.getByText('WhatsApp')).toBeDefined();
    expect(screen.getByText('Scroll to Section')).toBeDefined();
  });

  it('renders target URL input when type is url', () => {
    render(<ButtonEditor {...defaultProps} buttonType="url" buttonTarget="https://example.com" />);
    expect(screen.getByLabelText('Target URL')).toBeDefined();
    expect(screen.getByDisplayValue('https://example.com')).toBeDefined();
    expect(screen.getByPlaceholderText('https://example.com')).toBeDefined();
  });

  it('renders WhatsApp number input when type is whatsapp', () => {
    render(<ButtonEditor {...defaultProps} buttonType="whatsapp" buttonTarget="+1234567890" />);
    expect(screen.getByLabelText('WhatsApp Number')).toBeDefined();
    expect(screen.getByDisplayValue('+1234567890')).toBeDefined();
    expect(screen.getByPlaceholderText('+1234567890')).toBeDefined();
  });

  it('renders scroll-to-section select when type is scroll', () => {
    const sections = [
      { id: 1, type: 'about', label: 'About Us', show: true, navigation_mode: 'menu' as const, sort_order: 0, layout: 'full-width' as const, content: {} },
    ];
    render(<ButtonEditor {...defaultProps} buttonType="scroll" sections={sections} />);
    const labels = screen.getAllByText('Scroll to Section');
    expect(labels.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('About Us')).toBeDefined();
  });

  it('shows "Include country code" hint for whatsapp type', () => {
    render(<ButtonEditor {...defaultProps} buttonType="whatsapp" />);
    expect(screen.getByText('Include country code')).toBeDefined();
  });

  it('calls onChange when target URL changes', async () => {
    const user = userEvent.setup();
    render(<ButtonEditor {...defaultProps} buttonType="url" buttonTarget="" />);
    const input = screen.getByLabelText('Target URL');
    await user.type(input, 'https://new.com');
    expect(defaultOnChange).toHaveBeenCalledWith('buttonTarget', expect.any(String));
  });

  it('renders alignment radio group with left/center/right options', () => {
    render(<ButtonEditor {...defaultProps} />);
    expect(screen.getByText('Alignment')).toBeDefined();
    expect(screen.getByLabelText('Left')).toBeDefined();
    expect(screen.getByLabelText('Center')).toBeDefined();
    expect(screen.getByLabelText('Right')).toBeDefined();
  });

  it('renders button style radio group with primary/outline/secondary options', () => {
    render(<ButtonEditor {...defaultProps} />);
    expect(screen.getByText('Button Style')).toBeDefined();
    expect(screen.getByLabelText('Primary')).toBeDefined();
    expect(screen.getByLabelText('Outline')).toBeDefined();
    expect(screen.getByLabelText('Secondary')).toBeDefined();
  });

  it('renders subtitle textarea', () => {
    render(<ButtonEditor {...defaultProps} buttonSubtitle="Ready to get started?" />);
    expect(screen.getByLabelText('Subtitle (optional)')).toBeDefined();
    expect(screen.getByDisplayValue('Ready to get started?')).toBeDefined();
  });

  it('calls onChange when subtitle changes', async () => {
    const user = userEvent.setup();
    render(<ButtonEditor {...defaultProps} buttonSubtitle="" />);
    const textarea = screen.getByLabelText('Subtitle (optional)');
    await user.type(textarea, 'New subtitle');
    expect(defaultOnChange).toHaveBeenCalledWith('buttonSubtitle', 'N');
    expect(defaultOnChange).toHaveBeenCalledWith('buttonSubtitle', expect.any(String));
  });

  it('calls onChange when action type changes', async () => {
    const user = userEvent.setup();
    render(<ButtonEditor {...defaultProps} buttonType="url" />);
    const selects = screen.getAllByTestId('select');
    const actionSelect = selects[0];
    await user.selectOptions(actionSelect, 'whatsapp');
    expect(defaultOnChange).toHaveBeenCalledWith('buttonType', 'whatsapp');
  });

  it('calls onChange when alignment is changed via radio', async () => {
    const user = userEvent.setup();
    render(<ButtonEditor {...defaultProps} buttonAlignment="center" />);
    await user.click(screen.getByLabelText('Left'));
    expect(defaultOnChange).toHaveBeenCalledWith('buttonAlignment', 'left');
  });

  it('calls onChange when button style is changed via radio', async () => {
    const user = userEvent.setup();
    render(<ButtonEditor {...defaultProps} buttonStyle="primary" />);
    await user.click(screen.getByLabelText('Outline'));
    expect(defaultOnChange).toHaveBeenCalledWith('buttonStyle', 'outline');
  });

  it('calls onChange when whatsapp target changes', async () => {
    const user = userEvent.setup();
    render(<ButtonEditor {...defaultProps} buttonType="whatsapp" buttonTarget="" />);
    const input = screen.getByLabelText('WhatsApp Number');
    await user.type(input, '+15551234');
    expect(defaultOnChange).toHaveBeenCalledWith('buttonTarget', expect.any(String));
  });

  it('calls onChange when scroll target section is selected', async () => {
    const user = userEvent.setup();
    const sections = [
      { id: 1, type: 'about', label: 'About Us', show: true, navigation_mode: 'menu' as const, sort_order: 0, layout: 'full-width' as const, content: {} },
    ];
    render(<ButtonEditor {...defaultProps} buttonType="scroll" sections={sections} buttonTarget="" />);
    const selects = screen.getAllByTestId('select');
    // The second select is the scroll-to-section select
    const scrollSelect = selects[1];
    await user.selectOptions(scrollSelect, '1');
    expect(defaultOnChange).toHaveBeenCalledWith('buttonTarget', '1');
  });

  it('filters scrollable sections (excludes hidden and page mode sections)', () => {
    const sections = [
      { id: 1, type: 'about', label: 'About', show: true, navigation_mode: 'menu' as const, sort_order: 0, layout: 'full-width' as const, content: {} },
      { id: 2, type: 'gallery', label: 'Gallery', show: true, navigation_mode: 'hidden' as const, sort_order: 1, layout: 'full-width' as const, content: {} },
      { id: 3, type: 'info', label: 'Info Page', show: true, navigation_mode: 'page' as const, sort_order: 2, layout: 'full-width' as const, content: {} },
      { id: 4, type: 'location', label: 'Location', show: false, navigation_mode: 'menu' as const, sort_order: 3, layout: 'full-width' as const, content: {} },
      { id: 5, type: 'details', label: 'Details', show: true, navigation_mode: 'submenu' as const, sort_order: 4, layout: 'full-width' as const, content: {} },
    ];
    render(<ButtonEditor {...defaultProps} buttonType="scroll" sections={sections} />);

    // "About" (show=true, menu) and "Details" (show=true, submenu) should appear
    expect(screen.getByText('About')).toBeDefined();
    expect(screen.getByText('Details')).toBeDefined();

    // "Gallery" (hidden), "Info Page" (page), "Location" (show=false) should NOT appear
    expect(screen.queryByText('Gallery')).toBeNull();
    expect(screen.queryByText('Info Page')).toBeNull();
    expect(screen.queryByText('Location')).toBeNull();
  });
});
