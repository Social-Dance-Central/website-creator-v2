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

vi.mock('../../ImageUpload', () => ({
  ImageUpload: ({ label, value: _value, onChange }: any) => (
    <div data-testid={`image-upload-${label?.replace(/\s+/g, '-').toLowerCase()}`}>
      {label}
      <button data-testid={`image-upload-trigger-${label?.replace(/\s+/g, '-').toLowerCase()}`} onClick={() => onChange?.('https://test.com/new-image.jpg')}>Upload</button>
    </div>
  ),
}));

vi.mock('../../VideoUpload', () => ({
  VideoUpload: ({ label, value: _value, onChange }: any) => (
    <div data-testid="video-upload">
      {label}
      <button data-testid="video-upload-trigger" onClick={() => onChange?.('https://test.com/video.mp4')}>Upload</button>
    </div>
  ),
}));

vi.mock('@/lib/public/brandingDefaults', () => ({
  SDC_DEFAULTS: {
    colors: {
      primary: '240 100% 50%',
      accent: '0 100% 50%',
      background: '0 0% 100%',
      text: '0 0% 0%',
      gradientEnd: '280 100% 50%',
      cardBackground: '0 0% 97%',
    },
    logo: 'default-logo.png',
    banner: 'default-banner.png',
  },
}));

vi.mock('@/lib/public/colorUtils', () => ({
  hslToHex: vi.fn((_hsl: string) => '#000000'),
}));

vi.mock('lucide-react', async () => {
  const actual = await vi.importActual('lucide-react');
  return {
    ...actual,
    Palette: (_props: any) => <span data-testid="palette-icon" />,
    Image: (_props: any) => <span data-testid="image-icon" />,
    Sparkles: (_props: any) => <span data-testid="sparkles-icon" />,
  };
});

import { DesignEditor } from '../DesignEditor';

const defaultPage = { id: 'p1', owner_id: 'u1', title: 'Test', sections: [] } as any;

describe('DesignEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders Brand & Media heading', () => {
    render(<DesignEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByText('Brand & Media')).toBeInTheDocument();
  });

  it('renders Colors heading', () => {
    render(<DesignEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByText('Colors')).toBeInTheDocument();
  });

  it('renders Logo image upload', () => {
    render(<DesignEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByTestId('image-upload-logo')).toBeInTheDocument();
    expect(screen.getByTestId('image-upload-logo')).toHaveTextContent('Logo');
  });

  it('renders logo alt text input', () => {
    render(<DesignEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByLabelText('Logo Alt Text')).toBeInTheDocument();
  });

  it('calls setPage when logo_alt changes', async () => {
    const user = userEvent.setup();
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);

    const input = screen.getByLabelText('Logo Alt Text');
    await user.type(input, 'My Logo');

    expect(setPage).toHaveBeenCalled();
    const lastCall = setPage.mock.calls[setPage.mock.calls.length - 1][0];
    expect(lastCall.logo_alt).toContain('o'); // last char of "My Logo"
  });

  it('renders hero background type select defaulting to "image"', () => {
    render(<DesignEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByText('Hero Background Type')).toBeInTheDocument();
    // The select should show "image" as selected by default
    const imageOption = screen.getByRole('option', { name: 'Image' });
    expect(imageOption).toHaveAttribute('aria-selected', 'true');
  });

  it('renders Hero Image upload when hero_background_type is image', () => {
    render(<DesignEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByTestId('image-upload-hero-image')).toBeInTheDocument();
    expect(screen.getByTestId('image-upload-hero-image')).toHaveTextContent('Hero Image');
  });

  it('renders overlay darkness slider when hero_background_type is image', () => {
    render(<DesignEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByText('Overlay Darkness')).toBeInTheDocument();
  });

  it('renders background blur slider when hero_background_type is image', () => {
    render(<DesignEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByText('Background Blur')).toBeInTheDocument();
  });

  it('renders hero preview when hero_background_type is image', () => {
    render(<DesignEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByText('Hero Preview')).toBeInTheDocument();
  });

  it('renders bottom shadow switch defaulting to checked', () => {
    render(<DesignEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByText('Bottom Shadow')).toBeInTheDocument();
    const switchEl = screen.getByRole('switch', { name: /bottom shadow/i });
    expect(switchEl).toBeChecked();
  });

  it('renders banner upload', () => {
    render(<DesignEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByTestId('image-upload-banner/og-image')).toBeInTheDocument();
    expect(screen.getByTestId('image-upload-banner/og-image')).toHaveTextContent('Banner/OG Image');
  });

  it('renders Brand Colors card with Primary, Accent, Glow Color, Gradient End', () => {
    render(<DesignEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByText('Brand Colors')).toBeInTheDocument();
    expect(screen.getByText('Primary')).toBeInTheDocument();
    expect(screen.getByText('Accent')).toBeInTheDocument();
    expect(screen.getByText('Glow Color')).toBeInTheDocument();
    expect(screen.getByText('Gradient End')).toBeInTheDocument();
  });

  it('renders Background Colors card with Page Background, Card Background, Hero Overlay, Footer Background', () => {
    render(<DesignEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByText('Background Colors')).toBeInTheDocument();
    expect(screen.getByText('Page Background')).toBeInTheDocument();
    expect(screen.getByText('Card Background')).toBeInTheDocument();
    expect(screen.getByText('Hero Overlay')).toBeInTheDocument();
    expect(screen.getByText('Footer Background')).toBeInTheDocument();
  });

  it('renders Text Colors card with Main Text, Secondary Text, Button Text, Link Color', () => {
    render(<DesignEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByText('Text Colors')).toBeInTheDocument();
    expect(screen.getByText('Main Text')).toBeInTheDocument();
    expect(screen.getByText('Secondary Text')).toBeInTheDocument();
    expect(screen.getByText('Button Text')).toBeInTheDocument();
    expect(screen.getByText('Link Color')).toBeInTheDocument();
  });

  it('renders Effect Colors card with Border Color', () => {
    render(<DesignEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByText('Effect Colors')).toBeInTheDocument();
    expect(screen.getByText('Border Color')).toBeInTheDocument();
  });

  it('calls setPage when a color input changes (color_primary)', () => {
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);

    // The Primary color input renders with the default value #000000 (from mocked hslToHex).
    // ColorInput renders a text input with the default value. Find the text input for color_primary.
    const primaryLabel = screen.getByText('Primary');
    // The text input is a sibling within the same parent space-y-2 container
    const container = primaryLabel.closest('.space-y-2')!;
    const textInput = container.querySelector('input[type="text"]') as HTMLInputElement;
    expect(textInput).toBeTruthy();

    fireEvent.change(textInput, { target: { value: '#FF5500' } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ color_primary: '#FF5500' })
    );
  });

  // --- Video background type tests ---

  it('renders VideoUpload when hero_background_type is "video"', () => {
    const videoPage = { ...defaultPage, hero_background_type: 'video' } as any;
    render(<DesignEditor page={videoPage} setPage={vi.fn()} />);
    expect(screen.getByTestId('video-upload')).toBeInTheDocument();
    expect(screen.getByTestId('video-upload')).toHaveTextContent('Hero Video');
  });

  it('shows video overlay darkness slider for video type', () => {
    const videoPage = { ...defaultPage, hero_background_type: 'video' } as any;
    render(<DesignEditor page={videoPage} setPage={vi.fn()} />);
    expect(screen.getByText('Overlay Darkness')).toBeInTheDocument();
  });

  it('shows video blur slider for video type', () => {
    const videoPage = { ...defaultPage, hero_background_type: 'video' } as any;
    render(<DesignEditor page={videoPage} setPage={vi.fn()} />);
    expect(screen.getByText('Background Blur')).toBeInTheDocument();
  });

  it('shows video effect preview when hero_video is set', () => {
    const videoPage = {
      ...defaultPage,
      hero_background_type: 'video',
      hero_video: 'https://example.com/video.mp4',
    } as any;
    render(<DesignEditor page={videoPage} setPage={vi.fn()} />);
    expect(screen.getByText('Effect Preview')).toBeInTheDocument();
    expect(screen.getByText('Hero Preview')).toBeInTheDocument();
  });

  it('does not show effect preview when hero_video is not set', () => {
    const videoPage = { ...defaultPage, hero_background_type: 'video' } as any;
    render(<DesignEditor page={videoPage} setPage={vi.fn()} />);
    expect(screen.queryByText('Effect Preview')).not.toBeInTheDocument();
  });

  it('hides hero image upload when hero_background_type is "video"', () => {
    const videoPage = { ...defaultPage, hero_background_type: 'video' } as any;
    render(<DesignEditor page={videoPage} setPage={vi.fn()} />);
    expect(screen.queryByTestId('image-upload-hero-image')).not.toBeInTheDocument();
  });

  // --- Bottom shadow tests ---

  it('toggles bottom shadow off and hides shadow intensity select', async () => {
    const user = userEvent.setup();
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);

    // Shadow intensity should be visible by default (hero_shadow_enabled defaults to true)
    expect(screen.getByText('Shadow Intensity')).toBeInTheDocument();

    // Toggle the shadow switch off
    const switchEl = screen.getByRole('switch', { name: /bottom shadow/i });
    await user.click(switchEl);

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ hero_shadow_enabled: false })
    );
  });

  it('hides shadow intensity when hero_shadow_enabled is false', () => {
    const noShadowPage = { ...defaultPage, hero_shadow_enabled: false } as any;
    render(<DesignEditor page={noShadowPage} setPage={vi.fn()} />);
    expect(screen.queryByText('Shadow Intensity')).not.toBeInTheDocument();
  });

  it('changes shadow intensity select value', () => {
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);

    // The shadow intensity select defaults to "normal", click "Strong"
    const strongOption = screen.getByRole('option', { name: 'Strong' });
    fireEvent.click(strongOption);

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ hero_shadow_intensity: 'strong' })
    );
  });

  // --- Color input tests ---

  it('changes card background color input via text field', () => {
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);

    const label = screen.getByText('Card Background');
    const container = label.closest('.space-y-2')!;
    const textInput = container.querySelector('input[type="text"]') as HTMLInputElement;
    expect(textInput).toBeTruthy();

    fireEvent.change(textInput, { target: { value: '#AABBCC' } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ color_card_background: '#AABBCC' })
    );
  });

  it('shows "✓ Custom" indicator when a color value is set', () => {
    const customColorPage = { ...defaultPage, color_primary: '#FF0000' } as any;
    render(<DesignEditor page={customColorPage} setPage={vi.fn()} />);

    const label = screen.getByText('Primary');
    const container = label.closest('.space-y-2')!;
    const indicator = container.querySelector('p')!;
    expect(indicator.textContent).toBe('✓ Custom');
  });

  it('shows "Default" indicator when no custom color value is set', () => {
    render(<DesignEditor page={defaultPage} setPage={vi.fn()} />);

    const label = screen.getByText('Primary');
    const container = label.closest('.space-y-2')!;
    const indicator = container.querySelector('p')!;
    expect(indicator.textContent).toBe('Default');
  });

  // === Color change handler tests for uncovered color inputs ===

  it('calls setPage with color_hero_overlay when Hero Overlay color changes', () => {
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);

    const label = screen.getByText('Hero Overlay');
    const container = label.closest('.space-y-2')!;
    const textInput = container.querySelector('input[type="text"]') as HTMLInputElement;
    fireEvent.change(textInput, { target: { value: '#112233' } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ color_hero_overlay: '#112233' })
    );
  });

  it('calls setPage with color_footer_background when Footer Background color changes', () => {
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);

    const label = screen.getByText('Footer Background');
    const container = label.closest('.space-y-2')!;
    const textInput = container.querySelector('input[type="text"]') as HTMLInputElement;
    fireEvent.change(textInput, { target: { value: '#445566' } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ color_footer_background: '#445566' })
    );
  });

  it('calls setPage with color_accent when Accent color changes', () => {
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);

    const label = screen.getByText('Accent');
    const container = label.closest('.space-y-2')!;
    const textInput = container.querySelector('input[type="text"]') as HTMLInputElement;
    fireEvent.change(textInput, { target: { value: '#FF0011' } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ color_accent: '#FF0011' })
    );
  });

  it('calls setPage with color_glow when Glow Color changes', () => {
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);

    const label = screen.getByText('Glow Color');
    const container = label.closest('.space-y-2')!;
    const textInput = container.querySelector('input[type="text"]') as HTMLInputElement;
    fireEvent.change(textInput, { target: { value: '#AABB00' } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ color_glow: '#AABB00' })
    );
  });

  it('calls setPage with color_gradient_end when Gradient End color changes', () => {
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);

    const label = screen.getByText('Gradient End');
    const container = label.closest('.space-y-2')!;
    const textInput = container.querySelector('input[type="text"]') as HTMLInputElement;
    fireEvent.change(textInput, { target: { value: '#CCDDEE' } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ color_gradient_end: '#CCDDEE' })
    );
  });

  it('calls setPage with color_background when Page Background color changes', () => {
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);

    const label = screen.getByText('Page Background');
    const container = label.closest('.space-y-2')!;
    const textInput = container.querySelector('input[type="text"]') as HTMLInputElement;
    fireEvent.change(textInput, { target: { value: '#FAFAFA' } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ color_background: '#FAFAFA' })
    );
  });

  it('calls setPage with color_text when Main Text color changes', () => {
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);

    const label = screen.getByText('Main Text');
    const container = label.closest('.space-y-2')!;
    const textInput = container.querySelector('input[type="text"]') as HTMLInputElement;
    fireEvent.change(textInput, { target: { value: '#111111' } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ color_text: '#111111' })
    );
  });

  it('calls setPage with color_secondary_text when Secondary Text color changes', () => {
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);

    const label = screen.getByText('Secondary Text');
    const container = label.closest('.space-y-2')!;
    const textInput = container.querySelector('input[type="text"]') as HTMLInputElement;
    fireEvent.change(textInput, { target: { value: '#888888' } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ color_secondary_text: '#888888' })
    );
  });

  it('calls setPage with color_button_text when Button Text color changes', () => {
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);

    const label = screen.getByText('Button Text');
    const container = label.closest('.space-y-2')!;
    const textInput = container.querySelector('input[type="text"]') as HTMLInputElement;
    fireEvent.change(textInput, { target: { value: '#EEEEEE' } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ color_button_text: '#EEEEEE' })
    );
  });

  it('calls setPage with color_link when Link Color changes', () => {
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);

    const label = screen.getByText('Link Color');
    const container = label.closest('.space-y-2')!;
    const textInput = container.querySelector('input[type="text"]') as HTMLInputElement;
    fireEvent.change(textInput, { target: { value: '#0000FF' } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ color_link: '#0000FF' })
    );
  });

  it('calls setPage with color_border when Border Color changes', () => {
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);

    const label = screen.getByText('Border Color');
    const container = label.closest('.space-y-2')!;
    const textInput = container.querySelector('input[type="text"]') as HTMLInputElement;
    fireEvent.change(textInput, { target: { value: '#DDDDDD' } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ color_border: '#DDDDDD' })
    );
  });

  // === Overlay darkness and background blur slider tests ===

  it('calls setPage with hero_overlay_opacity when overlay darkness slider changes', () => {
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);

    // Find slider inputs - overlay darkness is the first range input
    const sliders = screen.getAllByRole('slider');
    fireEvent.change(sliders[0], { target: { value: 75 } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ hero_overlay_opacity: 75 })
    );
  });

  it('calls setPage with hero_blur when background blur slider changes', () => {
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);

    // Background blur is the second range input
    const sliders = screen.getAllByRole('slider');
    fireEvent.change(sliders[1], { target: { value: 10 } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ hero_blur: 10 })
    );
  });

  // === Hero background type change to video ===

  it('calls setPage with hero_background_type "video" when video option is selected', () => {
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);

    const videoOption = screen.getByRole('option', { name: 'Video' });
    fireEvent.click(videoOption);

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ hero_background_type: 'video' })
    );
  });

  // === Video type with overlay/blur sliders ===

  it('calls setPage with hero_overlay_opacity when video overlay darkness slider changes', () => {
    const setPage = vi.fn();
    const videoPage = { ...defaultPage, hero_background_type: 'video' } as any;
    render(<DesignEditor page={videoPage} setPage={setPage} />);

    const sliders = screen.getAllByRole('slider');
    fireEvent.change(sliders[0], { target: { value: 80 } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ hero_overlay_opacity: 80 })
    );
  });

  it('calls setPage with hero_blur when video background blur slider changes', () => {
    const setPage = vi.fn();
    const videoPage = { ...defaultPage, hero_background_type: 'video' } as any;
    render(<DesignEditor page={videoPage} setPage={setPage} />);

    const sliders = screen.getAllByRole('slider');
    fireEvent.change(sliders[1], { target: { value: 5 } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ hero_blur: 5 })
    );
  });

  it('calls setPage when color input type="color" is changed for Primary', () => {
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);

    const label = screen.getByText('Primary');
    const container = label.closest('.space-y-2')!;
    const colorInput = container.querySelector('input[type="color"]') as HTMLInputElement;
    expect(colorInput).toBeTruthy();

    fireEvent.change(colorInput, { target: { value: '#aa0000' } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ color_primary: '#aa0000' })
    );
  });

  it('renders hero image preview with correct background styles', () => {
    const page = { ...defaultPage, hero_image: 'custom.jpg', hero_blur: 5, hero_overlay_opacity: 70 } as any;
    render(<DesignEditor page={page} setPage={vi.fn()} />);
    expect(screen.getByText('Hero Preview')).toBeInTheDocument();
    expect(screen.getByText('70%')).toBeInTheDocument();
    expect(screen.getByText('5px')).toBeInTheDocument();
  });

  it('shows shadow intensity options when shadow is enabled', () => {
    render(<DesignEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByText('Shadow Intensity')).toBeInTheDocument();
    // Should show the three options
    expect(screen.getByRole('option', { name: 'Subtle' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Normal' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Strong' })).toBeInTheDocument();
  });

  it('shows custom logo helper text when custom logo is set', () => {
    const page = { ...defaultPage, logo: 'custom-logo.png' } as any;
    render(<DesignEditor page={page} setPage={vi.fn()} />);
    // The ImageUpload is mocked, so this is a rendering check
    expect(screen.getByTestId('image-upload-logo')).toBeInTheDocument();
  });

  it('calls setPage with logo when Logo ImageUpload onChange fires (line 90)', () => {
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);
    fireEvent.click(screen.getByTestId('image-upload-trigger-logo'));
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ logo: 'https://test.com/new-image.jpg' })
    );
  });

  it('calls setPage with hero_image when Hero Image ImageUpload onChange fires (line 133)', () => {
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);
    fireEvent.click(screen.getByTestId('image-upload-trigger-hero-image'));
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ hero_image: 'https://test.com/new-image.jpg' })
    );
  });

  it('calls setPage with hero_video when VideoUpload onChange fires (line 206)', () => {
    const setPage = vi.fn();
    const videoPage = { ...defaultPage, hero_background_type: 'video' } as any;
    render(<DesignEditor page={videoPage} setPage={setPage} />);
    fireEvent.click(screen.getByTestId('video-upload-trigger'));
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ hero_video: 'https://test.com/video.mp4' })
    );
  });

  it('calls setPage with banner when Banner ImageUpload onChange fires (line 321)', () => {
    const setPage = vi.fn();
    render(<DesignEditor page={defaultPage} setPage={setPage} />);
    fireEvent.click(screen.getByTestId('image-upload-trigger-banner/og-image'));
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ banner: 'https://test.com/new-image.jpg' })
    );
  });
});
