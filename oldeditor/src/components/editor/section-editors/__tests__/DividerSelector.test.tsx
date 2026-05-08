import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../../public/SectionDivider', () => ({
  SectionDivider: ({ type, color, intensity, flip }: any) => (
    <div
      data-testid="section-divider"
      data-type={type}
      data-color={color}
      data-intensity={intensity}
      data-flip={String(flip)}
    />
  ),
}));

import { DividerSelector } from '../DividerSelector';

describe('DividerSelector', () => {
  const defaultProps = {
    value: 'none',
    onChange: vi.fn(),
    sectionId: 'section-1',
  };

  it('renders "Bottom Divider" label', () => {
    render(<DividerSelector {...defaultProps} />);
    expect(screen.getByText('Bottom Divider')).toBeDefined();
  });

  it('renders all 7 divider type options', () => {
    render(<DividerSelector {...defaultProps} />);
    expect(screen.getByText('None')).toBeDefined();
    expect(screen.getByText('Wave')).toBeDefined();
    expect(screen.getByText('Slant')).toBeDefined();
    expect(screen.getByText('Curve')).toBeDefined();
    expect(screen.getByText('Triangle')).toBeDefined();
    expect(screen.getByText('Glow')).toBeDefined();
    expect(screen.getByText('Shadow')).toBeDefined();
  });

  it('renders "none" as selected by default', () => {
    render(<DividerSelector {...defaultProps} value="none" />);
    const noneLabel = screen.getByText('None').closest('label');
    expect(noneLabel?.className).toContain('border-primary');
  });

  it('renders "wave" as selected when value is wave', () => {
    render(<DividerSelector {...defaultProps} value="wave" />);
    const waveLabel = screen.getByText('Wave').closest('label');
    expect(waveLabel?.className).toContain('border-primary');
  });

  it('calls onChange when a divider type is selected', async () => {
    const onChange = vi.fn();
    render(<DividerSelector {...defaultProps} onChange={onChange} />);

    await userEvent.click(screen.getByText('Wave'));
    expect(onChange).toHaveBeenCalledWith('wave');
  });

  it('shows "Select a divider to preview" message when none is selected', () => {
    render(<DividerSelector {...defaultProps} value="none" />);
    expect(screen.getByText('Select a divider to preview')).toBeDefined();
  });

  it('renders preview with SectionDivider when a type is selected', () => {
    render(<DividerSelector {...defaultProps} value="wave" />);
    const divider = screen.getByTestId('section-divider');
    expect(divider).toBeDefined();
    expect(divider.getAttribute('data-type')).toBe('wave');
  });

  it('renders preview sections "Section Above" and "Next Section"', () => {
    render(<DividerSelector {...defaultProps} value="wave" />);
    expect(screen.getByText('Section Above')).toBeDefined();
    expect(screen.getByText('Next Section')).toBeDefined();
  });

  it('renders color picker when onColorChange is provided and type is not none/shadow', () => {
    render(
      <DividerSelector
        {...defaultProps}
        value="wave"
        onColorChange={vi.fn()}
      />
    );
    expect(screen.getByText('Divider Color')).toBeDefined();
  });

  it('does not render color picker when onColorChange is not provided', () => {
    render(<DividerSelector {...defaultProps} value="wave" />);
    expect(screen.queryByText('Divider Color')).toBeNull();
  });

  it('shows color input when color picker is visible', () => {
    render(
      <DividerSelector
        {...defaultProps}
        value="wave"
        onColorChange={vi.fn()}
      />
    );
    const colorInput = screen.getByPlaceholderText('Auto (page background)');
    expect(colorInput).toBeDefined();
  });

  it('calls onColorChange when color text input changes', async () => {
    const onColorChange = vi.fn();
    render(
      <DividerSelector
        {...defaultProps}
        value="wave"
        onColorChange={onColorChange}
      />
    );

    const textInput = screen.getByPlaceholderText('Auto (page background)');
    await userEvent.type(textInput, '#ff0000');
    expect(onColorChange).toHaveBeenCalled();
  });

  it('shows "Auto" reset button when custom color is set', () => {
    render(
      <DividerSelector
        {...defaultProps}
        value="wave"
        dividerColor="#ff0000"
        onColorChange={vi.fn()}
      />
    );
    expect(screen.getByText('Auto')).toBeDefined();
  });

  it('calls onColorChange with undefined when "Auto" button is clicked', async () => {
    const onColorChange = vi.fn();
    render(
      <DividerSelector
        {...defaultProps}
        value="wave"
        dividerColor="#ff0000"
        onColorChange={onColorChange}
      />
    );

    await userEvent.click(screen.getByText('Auto'));
    expect(onColorChange).toHaveBeenCalledWith(undefined);
  });

  it('renders intensity options when onIntensityChange is provided and type is glow', () => {
    render(
      <DividerSelector
        {...defaultProps}
        value="glow"
        onIntensityChange={vi.fn()}
      />
    );
    expect(screen.getByText('Intensity')).toBeDefined();
    expect(screen.getByText('Subtle')).toBeDefined();
    expect(screen.getByText('Normal')).toBeDefined();
    expect(screen.getByText('Strong')).toBeDefined();
  });

  it('renders intensity options when type is shadow', () => {
    render(
      <DividerSelector
        {...defaultProps}
        value="shadow"
        onIntensityChange={vi.fn()}
      />
    );
    expect(screen.getByText('Intensity')).toBeDefined();
    expect(screen.getByText('Subtle')).toBeDefined();
  });

  it('shows disabled intensity section for non-glow/shadow types', () => {
    render(
      <DividerSelector
        {...defaultProps}
        value="wave"
        onIntensityChange={vi.fn()}
      />
    );
    expect(screen.getByText('Intensity')).toBeDefined();
    expect(screen.getByText(/available for glow and shadow/i)).toBeDefined();
  });

  it('does not render intensity section when onIntensityChange is not provided', () => {
    render(<DividerSelector {...defaultProps} value="glow" />);
    expect(screen.queryByText('Subtle')).toBeNull();
  });

  it('passes correct color to preview', () => {
    render(
      <DividerSelector
        {...defaultProps}
        value="curve"
        dividerColor="#00ff00"
      />
    );
    const divider = screen.getByTestId('section-divider');
    expect(divider.getAttribute('data-color')).toBe('#00ff00');
  });

  it('uses page background color when no divider color is set', () => {
    render(
      <DividerSelector
        {...defaultProps}
        value="curve"
        pageBackgroundColor="#123456"
      />
    );
    const divider = screen.getByTestId('section-divider');
    expect(divider.getAttribute('data-color')).toBe('#123456');
  });

  it('falls back to hsl(var(--background)) when no colors are set', () => {
    render(<DividerSelector {...defaultProps} value="curve" />);
    const divider = screen.getByTestId('section-divider');
    expect(divider.getAttribute('data-color')).toBe('hsl(var(--background))');
  });

  it('disables color picker section for shadow type', () => {
    render(
      <DividerSelector
        {...defaultProps}
        value="shadow"
        onColorChange={vi.fn()}
      />
    );
    expect(screen.getByText(/shadow uses automatic gradient/i)).toBeDefined();
  });

  it('handles undefined value gracefully (defaults to "none")', () => {
    render(
      <DividerSelector
        value={undefined as any}
        onChange={vi.fn()}
        sectionId="s1"
      />
    );
    expect(screen.getByText('Select a divider to preview')).toBeDefined();
  });

  it('calls onColorChange when the color picker input changes (line 178)', async () => {
    const onColorChange = vi.fn();
    render(
      <DividerSelector
        {...defaultProps}
        value="wave"
        onColorChange={onColorChange}
      />
    );
    // Find the color-type input
    const colorInput = document.querySelector('input[type="color"]') as HTMLInputElement;
    expect(colorInput).not.toBeNull();
    // Change the color value via fireEvent since userEvent doesn't support color inputs
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.change(colorInput, { target: { value: '#ff0000' } });
    expect(onColorChange).toHaveBeenCalledWith('#ff0000');
  });

  it('calls onIntensityChange when intensity radio is clicked (line 210)', async () => {
    const onIntensityChange = vi.fn();
    render(
      <DividerSelector
        {...defaultProps}
        value="glow"
        dividerIntensity="normal"
        onIntensityChange={onIntensityChange}
      />
    );
    // Click the "Strong" intensity option
    await userEvent.click(screen.getByText('Strong'));
    expect(onIntensityChange).toHaveBeenCalledWith('strong');
  });

  it('calls onColorChange with undefined when text input is cleared (line 184)', async () => {
    const onColorChange = vi.fn();
    render(
      <DividerSelector
        {...defaultProps}
        value="wave"
        dividerColor="#FF0000"
        onColorChange={onColorChange}
      />
    );
    const textInput = screen.getByPlaceholderText('Auto (page background)');
    await userEvent.clear(textInput);
    // Clearing the input should call onChange with undefined (empty string || undefined)
    expect(onColorChange).toHaveBeenCalledWith(undefined);
  });
});
