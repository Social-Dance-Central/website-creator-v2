import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Mock Radix Select with native HTML elements for jsdom compatibility
vi.mock('@/components/ui/select', async () => {
  const React = await import('react');
  return {
    Select: ({ value, onValueChange, children }: any) => (
      <div data-testid="select-root" data-value={value}>
        {React.Children.map(children, (child: any) => {
          if (!child) return null;
          if (child.type?.displayName === 'MockSelectContent') {
            return React.cloneElement(child, { onValueChange, currentValue: value });
          }
          if (child.type?.displayName === 'MockSelectTrigger') {
            return React.cloneElement(child, { currentValue: value });
          }
          return child;
        })}
      </div>
    ),
    SelectTrigger: Object.assign(
      ({ children, currentValue: _currentValue, ...props }: any) => (
        <button role="combobox" aria-expanded="false" {...props}>{children}</button>
      ),
      { displayName: 'MockSelectTrigger' }
    ),
    SelectContent: Object.assign(
      ({ children, onValueChange, currentValue }: any) => (
        <div role="listbox">
          {React.Children.map(children, (child: any) => {
            if (!child) return null;
            if (typeof child === 'string' || typeof child === 'number') return child;
            return React.cloneElement(child, { onValueChange, currentValue });
          })}
        </div>
      ),
      { displayName: 'MockSelectContent' }
    ),
    SelectItem: ({ value, children, onValueChange, currentValue, disabled }: any) => (
      <div
        role="option"
        aria-selected={currentValue === value}
        aria-disabled={disabled}
        onClick={() => !disabled && onValueChange?.(value)}
        data-value={value}
      >
        {children}
      </div>
    ),
    SelectValue: ({ placeholder }: any) => <span>{placeholder}</span>,
  };
});

vi.mock('../../ImageUpload', () => ({
  ImageUpload: ({ label, value: _value, onChange }: any) => (
    <div data-testid="image-upload">
      {label}
      <button data-testid="image-upload-trigger" onClick={() => onChange?.('https://example.com/bg.jpg')}>
        Set Image
      </button>
    </div>
  ),
}));

vi.mock('lucide-react', () => {
  const icon = (props: any) => <span {...props} />;
  return {
    MousePointerClick: icon,
    Sparkles: icon,
    ChevronDown: icon,
    ChevronUp: icon,
    Check: icon,
  };
});

import { CTAEditor } from '../CTAEditor';

const defaultPage = {
  id: 'p1',
  owner_id: 'u1',
  title: 'Test',
  sections: [
    { id: 1, type: 'about', label: 'About', show: true, sort_order: 0 },
  ],
  show_bottom_cta: true,
  show_floating_cta: false,
};

const makePage = (overrides: Record<string, any> = {}) => ({
  ...defaultPage,
  ...overrides,
});

describe('CTAEditor', () => {
  it('renders bottom CTA heading', () => {
    render(<CTAEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Bottom CTA Section')).toBeDefined();
  });

  it('renders floating CTA heading', () => {
    render(<CTAEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Floating CTA Button')).toBeDefined();
  });

  it('calls setPage when show_bottom_cta switch is toggled off', async () => {
    const user = userEvent.setup();
    const setPage = vi.fn();
    render(<CTAEditor page={makePage({ show_bottom_cta: true })} setPage={setPage} />);

    const switches = screen.getAllByRole('switch');
    // First switch is "Show Bottom CTA"
    await user.click(switches[0]);

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ show_bottom_cta: false })
    );
  });

  it('renders bottom CTA fields when show_bottom_cta is true', () => {
    render(<CTAEditor page={makePage({ show_bottom_cta: true })} setPage={vi.fn()} />);
    expect(screen.getByText('Heading')).toBeDefined();
    expect(screen.getByText('Description')).toBeDefined();
    expect(screen.getByText('Button Label')).toBeDefined();
    expect(screen.getByText('Background Style')).toBeDefined();
  });

  it('calls setPage when bottom_cta_heading changes', () => {
    const setPage = vi.fn();
    render(
      <CTAEditor
        page={makePage({ show_bottom_cta: true, bottom_cta_heading: '' })}
        setPage={setPage}
      />
    );

    const headingInput = screen.getByPlaceholderText('Ready to Join?');
    fireEvent.change(headingInput, { target: { value: 'Join Now!' } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ bottom_cta_heading: 'Join Now!' })
    );
  });

  it('calls setPage when bottom_cta_description changes', () => {
    const setPage = vi.fn();
    render(
      <CTAEditor
        page={makePage({ show_bottom_cta: true, bottom_cta_description: '' })}
        setPage={setPage}
      />
    );

    const descriptionInput = screen.getByPlaceholderText(
      "Don't miss out on this amazing experience."
    );
    fireEvent.change(descriptionInput, {
      target: { value: 'Sign up today!' },
    });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ bottom_cta_description: 'Sign up today!' })
    );
  });

  it('calls setPage when bottom_cta_label changes', () => {
    const setPage = vi.fn();
    render(
      <CTAEditor
        page={makePage({ show_bottom_cta: true, bottom_cta_label: '' })}
        setPage={setPage}
      />
    );

    const labelInput = screen.getByPlaceholderText('Get Started');
    fireEvent.change(labelInput, { target: { value: 'Register' } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ bottom_cta_label: 'Register' })
    );
  });

  it('calls setPage when show_floating_cta switch is toggled on', async () => {
    const user = userEvent.setup();
    const setPage = vi.fn();
    render(<CTAEditor page={makePage({ show_floating_cta: false })} setPage={setPage} />);

    const switches = screen.getAllByRole('switch');
    // Switches order: [0] Show Bottom CTA, [1] Bottom CTA all pages, [2] Show Floating CTA, [3] Floating CTA all pages
    await user.click(switches[2]);

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ show_floating_cta: true })
    );
  });

  it('renders floating CTA fields when show_floating_cta is true', () => {
    render(<CTAEditor page={makePage({ show_floating_cta: true })} setPage={vi.fn()} />);
    // Floating CTA fields: Button Label, Action Type, Target
    const buttonLabels = screen.getAllByText('Button Label');
    expect(buttonLabels.length).toBeGreaterThanOrEqual(1);
    const actionTypes = screen.getAllByText('Action Type');
    expect(actionTypes.length).toBeGreaterThanOrEqual(1);
  });

  it('calls setPage when floating_cta_label changes', () => {
    const setPage = vi.fn();
    render(
      <CTAEditor
        page={makePage({ show_floating_cta: true, floating_cta_label: '' })}
        setPage={setPage}
      />
    );

    // When both bottom CTA and floating CTA are visible, there are multiple "Get Started" placeholders.
    // The floating CTA label input is the last one with that placeholder.
    const inputs = screen.getAllByPlaceholderText('Get Started');
    const floatingLabelInput = inputs[inputs.length - 1];
    fireEvent.change(floatingLabelInput, { target: { value: 'Book Now' } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ floating_cta_label: 'Book Now' })
    );
  });

  it('renders solid color input when bottom_cta_bg_type is solid', () => {
    render(
      <CTAEditor
        page={makePage({ show_bottom_cta: true, bottom_cta_bg_type: 'solid' })}
        setPage={vi.fn()}
      />
    );
    expect(screen.getByText('Background Color')).toBeDefined();
  });

  it('renders gradient inputs when bottom_cta_bg_type is gradient', () => {
    render(
      <CTAEditor
        page={makePage({ show_bottom_cta: true, bottom_cta_bg_type: 'gradient' })}
        setPage={vi.fn()}
      />
    );
    expect(screen.getByText('Start Color')).toBeDefined();
    expect(screen.getByText('End Color')).toBeDefined();
  });

  it('hides bottom CTA fields when show_bottom_cta is false', () => {
    render(<CTAEditor page={makePage({ show_bottom_cta: false })} setPage={vi.fn()} />);
    expect(screen.queryByText('Heading')).toBeNull();
    expect(screen.queryByText('Description')).toBeNull();
    expect(screen.queryByText('Background Style')).toBeNull();
  });

  it('hides floating CTA fields when show_floating_cta is false', () => {
    render(<CTAEditor page={makePage({ show_floating_cta: false })} setPage={vi.fn()} />);
    // The "Button Label" from bottom CTA may still be visible, but floating-specific fields
    // like a second "Button Label" should not appear. We check that only one set of Action Type exists
    // (from bottom CTA section, since show_bottom_cta defaults to true).
    const actionTypes = screen.getAllByText('Action Type');
    expect(actionTypes.length).toBe(1);
  });

  // --- Background style tests ---

  it('renders image upload when bottom_cta_bg_type is image', () => {
    render(
      <CTAEditor
        page={makePage({ show_bottom_cta: true, bottom_cta_bg_type: 'image' })}
        setPage={vi.fn()}
      />
    );
    expect(screen.getByTestId('image-upload')).toBeInTheDocument();
    expect(screen.getByTestId('image-upload')).toHaveTextContent('Background Image');
  });

  it('calls setPage when solid background color text input changes', () => {
    const setPage = vi.fn();
    render(
      <CTAEditor
        page={makePage({ show_bottom_cta: true, bottom_cta_bg_type: 'solid' })}
        setPage={setPage}
      />
    );
    // Find the text input for Background Color (not the color type input)
    const bgColorLabel = screen.getByText('Background Color');
    const container = bgColorLabel.closest('.space-y-2')!;
    const textInput = container.querySelector('input:not([type="color"])') as HTMLInputElement;
    expect(textInput).toBeTruthy();

    fireEvent.change(textInput, { target: { value: '#FF0000' } });
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ bottom_cta_bg_color: '#FF0000' })
    );
  });

  it('calls setPage when gradient start color changes', () => {
    const setPage = vi.fn();
    render(
      <CTAEditor
        page={makePage({ show_bottom_cta: true, bottom_cta_bg_type: 'gradient' })}
        setPage={setPage}
      />
    );
    const startLabel = screen.getByText('Start Color');
    const container = startLabel.closest('.space-y-2')!;
    const textInput = container.querySelector('input:not([type="color"])') as HTMLInputElement;
    expect(textInput).toBeTruthy();

    fireEvent.change(textInput, { target: { value: '#00FF00' } });
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ bottom_cta_bg_gradient_start: '#00FF00' })
    );
  });

  it('calls setPage when gradient end color changes', () => {
    const setPage = vi.fn();
    render(
      <CTAEditor
        page={makePage({ show_bottom_cta: true, bottom_cta_bg_type: 'gradient' })}
        setPage={setPage}
      />
    );
    const endLabel = screen.getByText('End Color');
    const container = endLabel.closest('.space-y-2')!;
    const textInput = container.querySelector('input:not([type="color"])') as HTMLInputElement;
    expect(textInput).toBeTruthy();

    fireEvent.change(textInput, { target: { value: '#0000FF' } });
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ bottom_cta_bg_gradient_end: '#0000FF' })
    );
  });

  it('does not show background color inputs when bg type is default', () => {
    render(
      <CTAEditor
        page={makePage({ show_bottom_cta: true, bottom_cta_bg_type: 'default' })}
        setPage={vi.fn()}
      />
    );
    expect(screen.queryByText('Background Color')).toBeNull();
    expect(screen.queryByText('Start Color')).toBeNull();
    expect(screen.queryByText('End Color')).toBeNull();
    expect(screen.queryByTestId('image-upload')).toBeNull();
  });

  // --- Action type and target tests ---

  it('calls setPage when bottom CTA action type is changed to whatsapp', () => {
    const setPage = vi.fn();
    render(
      <CTAEditor
        page={makePage({ show_bottom_cta: true, bottom_cta_type: 'url' })}
        setPage={setPage}
      />
    );

    const whatsappOption = screen.getByRole('option', { name: 'WhatsApp' });
    fireEvent.click(whatsappOption);

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ bottom_cta_type: 'whatsapp' })
    );
  });

  it('shows phone placeholder when bottom CTA type is whatsapp', () => {
    render(
      <CTAEditor
        page={makePage({ show_bottom_cta: true, bottom_cta_type: 'whatsapp' })}
        setPage={vi.fn()}
      />
    );
    expect(screen.getByPlaceholderText('+1234567890')).toBeInTheDocument();
  });

  it('renders section select when bottom CTA type is scroll-to-section', () => {
    render(
      <CTAEditor
        page={makePage({ show_bottom_cta: true, bottom_cta_type: 'scroll-to-section' })}
        setPage={vi.fn()}
      />
    );
    // Visible sections from defaultPage should be listed
    expect(screen.getByRole('option', { name: 'About' })).toBeInTheDocument();
  });

  it('shows "No visible sections" when scroll-to-section is selected but no visible sections exist', () => {
    render(
      <CTAEditor
        page={makePage({
          show_bottom_cta: true,
          bottom_cta_type: 'scroll-to-section',
          sections: [],
        })}
        setPage={vi.fn()}
      />
    );
    expect(screen.getByText('No visible sections')).toBeInTheDocument();
  });

  it('calls setPage when bottom CTA target input changes for url type', () => {
    const setPage = vi.fn();
    render(
      <CTAEditor
        page={makePage({ show_bottom_cta: true, bottom_cta_type: 'url', bottom_cta_target: '' })}
        setPage={setPage}
      />
    );

    const targetInput = screen.getByPlaceholderText('https://...');
    fireEvent.change(targetInput, { target: { value: 'https://example.com' } });
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ bottom_cta_target: 'https://example.com' })
    );
  });

  // --- Floating CTA action type and target tests ---

  it('shows phone placeholder for floating CTA when type is whatsapp', () => {
    render(
      <CTAEditor
        page={makePage({ show_floating_cta: true, floating_cta_type: 'whatsapp' })}
        setPage={vi.fn()}
      />
    );
    // There may be multiple phone placeholders (bottom CTA defaults to url so only one)
    const phoneInputs = screen.getAllByPlaceholderText('+1234567890');
    expect(phoneInputs.length).toBeGreaterThanOrEqual(1);
  });

  it('renders section select for floating CTA when type is scroll-to-section', () => {
    render(
      <CTAEditor
        page={makePage({ show_floating_cta: true, floating_cta_type: 'scroll-to-section' })}
        setPage={vi.fn()}
      />
    );
    // The About section from defaultPage should appear for the floating CTA section select
    const aboutOptions = screen.getAllByRole('option', { name: 'About' });
    expect(aboutOptions.length).toBeGreaterThanOrEqual(1);
  });

  // --- Tests for remaining uncovered onChange handlers ---

  it('calls setPage when bottom CTA scroll-to-section target is selected (line 108)', () => {
    const setPage = vi.fn();
    render(
      <CTAEditor
        page={makePage({
          show_bottom_cta: true,
          bottom_cta_type: 'scroll-to-section',
          bottom_cta_target: '',
          sections: [{ id: 1, type: 'about', label: 'About', show: true, sort_order: 0 }],
        })}
        setPage={setPage}
      />
    );

    const aboutOption = screen.getByRole('option', { name: 'About' });
    fireEvent.click(aboutOption);

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ bottom_cta_target: '1' })
    );
  });

  it('calls setPage when bottom CTA bg type is changed via select (line 146)', () => {
    const setPage = vi.fn();
    render(
      <CTAEditor
        page={makePage({ show_bottom_cta: true, bottom_cta_bg_type: 'default' })}
        setPage={setPage}
      />
    );

    const solidOption = screen.getByRole('option', { name: 'Solid Color' });
    fireEvent.click(solidOption);

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ bottom_cta_bg_type: 'solid' })
    );
  });

  it('calls setPage when solid background color picker changes (line 166)', () => {
    const setPage = vi.fn();
    render(
      <CTAEditor
        page={makePage({ show_bottom_cta: true, bottom_cta_bg_type: 'solid' })}
        setPage={setPage}
      />
    );
    const bgColorLabel = screen.getByText('Background Color');
    const container = bgColorLabel.closest('.space-y-2')!;
    const colorInput = container.querySelector('input[type="color"]') as HTMLInputElement;
    expect(colorInput).toBeTruthy();

    fireEvent.change(colorInput, { target: { value: '#aabbcc' } });
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ bottom_cta_bg_color: '#aabbcc' })
    );
  });

  it('calls setPage when gradient start color picker changes (line 186)', () => {
    const setPage = vi.fn();
    render(
      <CTAEditor
        page={makePage({ show_bottom_cta: true, bottom_cta_bg_type: 'gradient' })}
        setPage={setPage}
      />
    );
    const startLabel = screen.getByText('Start Color');
    const container = startLabel.closest('.space-y-2')!;
    const colorInput = container.querySelector('input[type="color"]') as HTMLInputElement;
    expect(colorInput).toBeTruthy();

    fireEvent.change(colorInput, { target: { value: '#112233' } });
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ bottom_cta_bg_gradient_start: '#112233' })
    );
  });

  it('calls setPage when gradient end color picker changes (line 202)', () => {
    const setPage = vi.fn();
    render(
      <CTAEditor
        page={makePage({ show_bottom_cta: true, bottom_cta_bg_type: 'gradient' })}
        setPage={setPage}
      />
    );
    const endLabel = screen.getByText('End Color');
    const container = endLabel.closest('.space-y-2')!;
    const colorInput = container.querySelector('input[type="color"]') as HTMLInputElement;
    expect(colorInput).toBeTruthy();

    fireEvent.change(colorInput, { target: { value: '#ddeeff' } });
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ bottom_cta_bg_gradient_end: '#ddeeff' })
    );
  });

  it('calls setPage when floating CTA action type is changed (line 267)', () => {
    const setPage = vi.fn();
    render(
      <CTAEditor
        page={makePage({ show_floating_cta: true, floating_cta_type: 'url' })}
        setPage={setPage}
      />
    );

    // There are multiple WhatsApp options (bottom CTA + floating CTA), get the last one
    const whatsappOptions = screen.getAllByRole('option', { name: 'WhatsApp' });
    const floatingWhatsapp = whatsappOptions[whatsappOptions.length - 1];
    fireEvent.click(floatingWhatsapp);

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ floating_cta_type: 'whatsapp' })
    );
  });

  it('calls setPage when floating CTA scroll-to-section target is selected (line 285)', () => {
    const setPage = vi.fn();
    render(
      <CTAEditor
        page={makePage({
          show_floating_cta: true,
          floating_cta_type: 'scroll-to-section',
          floating_cta_target: '',
          sections: [{ id: 1, type: 'about', label: 'About', show: true, sort_order: 0 }],
        })}
        setPage={setPage}
      />
    );

    // Find the About options - the floating one is the last one
    const aboutOptions = screen.getAllByRole('option', { name: 'About' });
    const floatingAbout = aboutOptions[aboutOptions.length - 1];
    fireEvent.click(floatingAbout);

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ floating_cta_target: '1' })
    );
  });

  it('calls setPage when floating CTA target input changes for url type (line 307)', () => {
    const setPage = vi.fn();
    render(
      <CTAEditor
        page={makePage({
          show_floating_cta: true,
          floating_cta_type: 'url',
          floating_cta_target: '',
        })}
        setPage={setPage}
      />
    );

    // Multiple https://... inputs exist; the floating one is the last
    const urlInputs = screen.getAllByPlaceholderText('https://...');
    const floatingTargetInput = urlInputs[urlInputs.length - 1];
    fireEvent.change(floatingTargetInput, { target: { value: 'https://floating.com' } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ floating_cta_target: 'https://floating.com' })
    );
  });

  it('calls setPage when background image is set via ImageUpload onChange (line 218)', async () => {
    const setPage = vi.fn();
    render(
      <CTAEditor
        page={makePage({ show_bottom_cta: true, bottom_cta_bg_type: 'image' })}
        setPage={setPage}
      />
    );

    // Click the mock ImageUpload trigger button
    const triggerButton = screen.getByTestId('image-upload-trigger');
    await userEvent.click(triggerButton);

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ bottom_cta_bg_image: 'https://example.com/bg.jpg' })
    );
  });
});
