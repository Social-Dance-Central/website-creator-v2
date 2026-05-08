import { describe, it, expect, vi, beforeEach } from 'vitest';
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
            return React.cloneElement(child as any, { currentValue: value } as any);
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
            return React.cloneElement(child, { onValueChange, currentValue });
          })}
        </div>
      ),
      { displayName: 'MockSelectContent' }
    ),
    SelectItem: ({ value, children, onValueChange, currentValue }: any) => (
      <div
        role="option"
        aria-selected={currentValue === value}
        onClick={() => onValueChange?.(value)}
        data-value={value}
      >
        {children}
      </div>
    ),
    SelectValue: ({ placeholder }: any) => <span>{placeholder}</span>,
  };
});

// Mock Slider with a native range input
vi.mock('@/components/ui/slider', () => ({
  Slider: ({ id, min, max, step, value, onValueChange, ...props }: any) => (
    <input
      type="range"
      id={id}
      data-testid={`slider-${id}`}
      min={min}
      max={max}
      step={step}
      value={value?.[0] ?? 0}
      onChange={(e: any) => onValueChange?.([Number(e.target.value)])}
      {...props}
    />
  ),
}));

vi.mock('../ImageUpload', () => ({
  ImageUpload: ({ label, onChange }: any) => (
    <div data-testid="image-upload">
      {label}
      <button data-testid="image-upload-trigger" onClick={() => onChange?.('https://cdn.test/bg.jpg')}>upload image</button>
    </div>
  ),
}));

vi.mock('../VideoUpload', () => ({
  VideoUpload: ({ label, onChange }: any) => (
    <div data-testid="video-upload">
      {label}
      <button data-testid="video-upload-trigger" onClick={() => onChange?.('https://cdn.test/vid.mp4')}>upload video</button>
    </div>
  ),
}));

vi.mock('../section-editors/DividerSelector', () => ({
  DividerSelector: ({ value, onChange, dividerColor: _dividerColor, onColorChange, dividerIntensity: _dividerIntensity, onIntensityChange }: any) => (
    <div data-testid="divider-selector">
      {value}
      <button data-testid="divider-change" onClick={() => onChange?.('wave')}>change divider</button>
      <button data-testid="divider-color-change" onClick={() => onColorChange?.('#ff0000')}>change color</button>
      <button data-testid="divider-intensity-change" onClick={() => onIntensityChange?.('strong')}>change intensity</button>
    </div>
  ),
}));

import { SectionBackgroundEditor } from '../SectionBackgroundEditor';

const defaultProps = {
  backgroundType: 'default' as const,
  sectionId: 'sec-1',
  onChange: vi.fn(),
};

describe('SectionBackgroundEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders Background heading', () => {
    render(<SectionBackgroundEditor {...defaultProps} />);
    expect(screen.getByText('Background')).toBeInTheDocument();
  });

  it('renders background type select with "default" value', () => {
    render(<SectionBackgroundEditor {...defaultProps} />);
    expect(screen.getByText('Default (Transparent)')).toBeInTheDocument();
  });

  it('calls onChange when background type changes', async () => {
    render(<SectionBackgroundEditor {...defaultProps} />);

    const solidOption = screen.getByRole('option', { name: /solid color/i });
    await userEvent.click(solidOption);

    expect(defaultProps.onChange).toHaveBeenCalledWith('background_type', 'solid');
  });

  it('renders color input when backgroundType is "solid"', () => {
    render(<SectionBackgroundEditor {...defaultProps} backgroundType="solid" />);

    expect(screen.getByLabelText('Color')).toBeInTheDocument();
  });

  it('calls onChange with background_color when solid color input changes', () => {
    render(
      <SectionBackgroundEditor {...defaultProps} backgroundType="solid" backgroundColor="#000000" />
    );

    const colorInput = screen.getByLabelText('Color');
    fireEvent.change(colorInput, { target: { value: '#ff0000' } });

    expect(defaultProps.onChange).toHaveBeenCalledWith('background_color', '#ff0000');
  });

  it('renders gradient start/end inputs when backgroundType is "gradient"', () => {
    render(<SectionBackgroundEditor {...defaultProps} backgroundType="gradient" />);

    expect(screen.getByLabelText('Gradient Start')).toBeInTheDocument();
    expect(screen.getByLabelText('Gradient End')).toBeInTheDocument();
  });

  it('renders gradient preview div when backgroundType is "gradient"', () => {
    render(
      <SectionBackgroundEditor
        {...defaultProps}
        backgroundType="gradient"
        gradientStart="#3B82F6"
        gradientEnd="#EC4899"
      />
    );

    const previewDiv = document.querySelector('.w-full.h-16.rounded-md.border');
    expect(previewDiv).toBeInTheDocument();
    expect(previewDiv).toHaveStyle({
      background: 'linear-gradient(135deg, #3B82F6, #EC4899)',
    });
  });

  it('calls onChange with gradient_start when gradient start changes', () => {
    render(<SectionBackgroundEditor {...defaultProps} backgroundType="gradient" />);

    const startInput = screen.getByLabelText('Gradient Start');
    fireEvent.change(startInput, { target: { value: '#00ff00' } });

    expect(defaultProps.onChange).toHaveBeenCalledWith('gradient_start', '#00ff00');
  });

  it('calls onChange with gradient_end when gradient end changes', () => {
    render(<SectionBackgroundEditor {...defaultProps} backgroundType="gradient" />);

    const endInput = screen.getByLabelText('Gradient End');
    fireEvent.change(endInput, { target: { value: '#0000ff' } });

    expect(defaultProps.onChange).toHaveBeenCalledWith('gradient_end', '#0000ff');
  });

  it('renders ImageUpload when backgroundType is "image"', () => {
    render(<SectionBackgroundEditor {...defaultProps} backgroundType="image" />);

    expect(screen.getByTestId('image-upload')).toBeInTheDocument();
    expect(screen.getByTestId('image-upload')).toHaveTextContent('Background Image');
  });

  it('renders overlay slider when backgroundType is "image"', () => {
    render(<SectionBackgroundEditor {...defaultProps} backgroundType="image" />);

    expect(screen.getByText('Overlay Darkness')).toBeInTheDocument();
    expect(screen.getByTestId('slider-overlay-opacity')).toBeInTheDocument();
  });

  it('renders VideoUpload when backgroundType is "video"', () => {
    render(<SectionBackgroundEditor {...defaultProps} backgroundType="video" />);

    expect(screen.getByTestId('video-upload')).toBeInTheDocument();
    expect(screen.getByTestId('video-upload')).toHaveTextContent('Background Video');
  });

  it('renders overlay slider when backgroundType is "video"', () => {
    render(<SectionBackgroundEditor {...defaultProps} backgroundType="video" />);

    expect(screen.getByText('Overlay Darkness')).toBeInTheDocument();
    expect(screen.getByTestId('slider-video-overlay-opacity')).toBeInTheDocument();
  });

  it('renders DividerSelector always', () => {
    render(<SectionBackgroundEditor {...defaultProps} />);

    expect(screen.getByTestId('divider-selector')).toBeInTheDocument();
  });

  it('shows half-width card note when layout is "card-half"', () => {
    render(<SectionBackgroundEditor {...defaultProps} layout="card-half" />);

    expect(
      screen.getByText(
        "For half-width cards, dividers appear after the row (second card's settings apply)."
      )
    ).toBeInTheDocument();
  });

  // --- Coverage: solid color text input onChange (line 83) ---
  it('calls onChange with background_color when solid color text input changes', () => {
    const onChange = vi.fn();
    render(
      <SectionBackgroundEditor {...defaultProps} backgroundType="solid" backgroundColor="#000000" onChange={onChange} />
    );
    // There are two inputs for color: one type="color" and one type="text"
    // The text input should show the same value
    const textInputs = screen.getAllByDisplayValue('#000000');
    // The text input is the second one (first is the color picker)
    const textInput = textInputs[textInputs.length - 1];
    fireEvent.change(textInput, { target: { value: '#123456' } });
    expect(onChange).toHaveBeenCalledWith('background_color', '#123456');
  });

  // --- Coverage: gradient start text input onChange (line 106) ---
  it('calls onChange with gradient_start from text input', () => {
    const onChange = vi.fn();
    render(
      <SectionBackgroundEditor {...defaultProps} backgroundType="gradient" gradientStart="#3B82F6" gradientEnd="#EC4899" onChange={onChange} />
    );
    const startInputs = screen.getAllByDisplayValue('#3B82F6');
    const startTextInput = startInputs[startInputs.length - 1];
    fireEvent.change(startTextInput, { target: { value: '#aabbcc' } });
    expect(onChange).toHaveBeenCalledWith('gradient_start', '#aabbcc');
  });

  // --- Coverage: gradient end text input onChange (line 126) ---
  it('calls onChange with gradient_end from text input', () => {
    const onChange = vi.fn();
    render(
      <SectionBackgroundEditor {...defaultProps} backgroundType="gradient" gradientStart="#3B82F6" gradientEnd="#EC4899" onChange={onChange} />
    );
    const endInputs = screen.getAllByDisplayValue('#EC4899');
    const endTextInput = endInputs[endInputs.length - 1];
    fireEvent.change(endTextInput, { target: { value: '#ddeeff' } });
    expect(onChange).toHaveBeenCalledWith('gradient_end', '#ddeeff');
  });

  // --- Coverage: ImageUpload onChange callback (line 148) ---
  it('calls onChange with background_image when ImageUpload triggers', async () => {
    const onChange = vi.fn();
    render(
      <SectionBackgroundEditor {...defaultProps} backgroundType="image" onChange={onChange} />
    );
    await userEvent.click(screen.getByTestId('image-upload-trigger'));
    expect(onChange).toHaveBeenCalledWith('background_image', 'https://cdn.test/bg.jpg');
  });

  // --- Coverage: overlay opacity slider for image (line 165) ---
  it('calls onChange with overlay_opacity when image overlay slider changes', () => {
    const onChange = vi.fn();
    render(
      <SectionBackgroundEditor {...defaultProps} backgroundType="image" overlayOpacity={50} onChange={onChange} />
    );
    const slider = screen.getByTestId('slider-overlay-opacity');
    fireEvent.change(slider, { target: { value: '75' } });
    expect(onChange).toHaveBeenCalledWith('overlay_opacity', 75);
  });

  // --- Coverage: VideoUpload onChange callback (line 200) ---
  it('calls onChange with background_video when VideoUpload triggers', async () => {
    const onChange = vi.fn();
    render(
      <SectionBackgroundEditor {...defaultProps} backgroundType="video" onChange={onChange} />
    );
    await userEvent.click(screen.getByTestId('video-upload-trigger'));
    expect(onChange).toHaveBeenCalledWith('background_video', 'https://cdn.test/vid.mp4');
  });

  // --- Coverage: overlay opacity slider for video (line 216) ---
  it('calls onChange with overlay_opacity when video overlay slider changes', () => {
    const onChange = vi.fn();
    render(
      <SectionBackgroundEditor {...defaultProps} backgroundType="video" overlayOpacity={50} onChange={onChange} />
    );
    const slider = screen.getByTestId('slider-video-overlay-opacity');
    fireEvent.change(slider, { target: { value: '30' } });
    expect(onChange).toHaveBeenCalledWith('overlay_opacity', 30);
  });

  // --- Coverage: DividerSelector onChange (line 235) ---
  it('calls onChange with divider_type when divider changes', async () => {
    const onChange = vi.fn();
    render(<SectionBackgroundEditor {...defaultProps} onChange={onChange} />);
    await userEvent.click(screen.getByTestId('divider-change'));
    expect(onChange).toHaveBeenCalledWith('divider_type', 'wave');
  });

  // --- Coverage: DividerSelector onColorChange (line 239) ---
  it('calls onChange with divider_color when divider color changes', async () => {
    const onChange = vi.fn();
    render(<SectionBackgroundEditor {...defaultProps} onChange={onChange} />);
    await userEvent.click(screen.getByTestId('divider-color-change'));
    expect(onChange).toHaveBeenCalledWith('divider_color', '#ff0000');
  });

  // --- Coverage: DividerSelector onIntensityChange (line 243) ---
  it('calls onChange with divider_intensity when divider intensity changes', async () => {
    const onChange = vi.fn();
    render(<SectionBackgroundEditor {...defaultProps} onChange={onChange} />);
    await userEvent.click(screen.getByTestId('divider-intensity-change'));
    expect(onChange).toHaveBeenCalledWith('divider_intensity', 'strong');
  });
});
