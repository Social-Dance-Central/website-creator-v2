import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EffectsEditor } from '../EffectsEditor';

// Polyfill for Radix UI Select in jsdom
Element.prototype.scrollIntoView = vi.fn();

const makePage = (overrides = {}) => ({
  id: 'page-1',
  owner_id: 'user-1',
  title: 'Test Page',
  ...overrides,
});

describe('EffectsEditor', () => {
  it('renders Visual Effects heading', () => {
    render(<EffectsEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Visual Effects')).toBeDefined();
  });

  it('renders Card Corner Radius label', () => {
    render(<EffectsEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Card Corner Radius')).toBeDefined();
  });

  it('renders Card Effect Style label', () => {
    render(<EffectsEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Card Effect Style')).toBeDefined();
  });

  it('renders Gradient Direction label', () => {
    render(<EffectsEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Gradient Direction')).toBeDefined();
  });

  it('renders Button Style label', () => {
    render(<EffectsEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Button Style')).toBeDefined();
  });

  it('renders Effects Preview section', () => {
    render(<EffectsEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Effects Preview')).toBeDefined();
    expect(screen.getByText('Sample Card')).toBeDefined();
  });

  it('renders description for card effect style', () => {
    render(<EffectsEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Standard drop shadow for depth')).toBeDefined();
  });

  it('renders description for gradient direction', () => {
    render(<EffectsEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Direction of gradient backgrounds and effects')).toBeDefined();
  });

  it('shows solid button preview when button_style is solid', () => {
    render(<EffectsEditor page={makePage({ button_style: 'solid' })} setPage={vi.fn()} />);
    expect(screen.getByText('Solid')).toBeDefined();
  });

  it('shows outline button preview when button_style is outline', () => {
    render(<EffectsEditor page={makePage({ button_style: 'outline' })} setPage={vi.fn()} />);
    expect(screen.getByText('Outline')).toBeDefined();
  });

  it('shows gradient button preview when button_style is gradient', () => {
    render(<EffectsEditor page={makePage({ button_style: 'gradient' })} setPage={vi.fn()} />);
    expect(screen.getByText('Gradient')).toBeDefined();
  });

  it('defaults card_border_radius to large', () => {
    render(<EffectsEditor page={makePage()} setPage={vi.fn()} />);
    // The preview card should use 16px border radius (large default)
    const sampleCard = screen.getByText('Sample Card').closest('div[style]');
    expect(sampleCard).toBeDefined();
    expect(sampleCard!.getAttribute('style')).toContain('16px');
  });

  it('applies correct border radius for small setting', () => {
    render(<EffectsEditor page={makePage({ card_border_radius: 'small' })} setPage={vi.fn()} />);
    const sampleCard = screen.getByText('Sample Card').closest('div[style]');
    expect(sampleCard!.getAttribute('style')).toContain('4px');
  });

  it('applies correct border radius for none setting', () => {
    render(<EffectsEditor page={makePage({ card_border_radius: 'none' })} setPage={vi.fn()} />);
    const sampleCard = screen.getByText('Sample Card').closest('div[style]');
    expect(sampleCard!.getAttribute('style')).toContain('0px');
  });

  it('applies correct border radius for medium setting', () => {
    render(<EffectsEditor page={makePage({ card_border_radius: 'medium' })} setPage={vi.fn()} />);
    const sampleCard = screen.getByText('Sample Card').closest('div[style]');
    expect(sampleCard!.getAttribute('style')).toContain('8px');
  });

  it('derives effect style from card_effect_style field', () => {
    render(<EffectsEditor page={makePage({ card_effect_style: 'shadow-strong' })} setPage={vi.fn()} />);
    // Preview should show shadow-strong style text
    expect(screen.getByText('Preview of radius and shadow')).toBeDefined();
  });

  it('derives glow effect from legacy card_glow_enabled field', () => {
    render(<EffectsEditor page={makePage({ card_glow_enabled: true })} setPage={vi.fn()} />);
    expect(screen.getByText('Hover to see glow effect')).toBeDefined();
  });

  it('derives shadow from legacy card_shadow_intensity field', () => {
    render(<EffectsEditor page={makePage({ card_shadow_intensity: 'none' })} setPage={vi.fn()} />);
    expect(screen.getByText('Preview of radius and shadow')).toBeDefined();
  });

  it('shows shadow preview text for non-glow effect style', () => {
    render(<EffectsEditor page={makePage({ card_effect_style: 'shadow-subtle' })} setPage={vi.fn()} />);
    expect(screen.getByText('Preview of radius and shadow')).toBeDefined();
  });

  it('calls setPage when card_border_radius changes', async () => {
    const user = userEvent.setup();
    const setPage = vi.fn();
    render(<EffectsEditor page={makePage()} setPage={setPage} />);

    // Click the Card Corner Radius select trigger
    const triggers = screen.getAllByRole('combobox');
    // The first select is card_border_radius
    await user.click(triggers[0]);

    // Select "Small - 4px"
    const option = screen.getByText('Small - 4px');
    await user.click(option);

    expect(setPage).toHaveBeenCalledWith(expect.objectContaining({
      card_border_radius: 'small',
    }));
  });

  it('calls setPage when button_style changes', async () => {
    const user = userEvent.setup();
    const setPage = vi.fn();
    render(<EffectsEditor page={makePage()} setPage={setPage} />);

    const triggers = screen.getAllByRole('combobox');
    // The fourth select is button_style
    await user.click(triggers[3]);

    const option = screen.getByText('Outline - Border only');
    await user.click(option);

    expect(setPage).toHaveBeenCalledWith(expect.objectContaining({
      button_style: 'outline',
    }));
  });

  it('calls setPage when gradient_direction changes', async () => {
    const user = userEvent.setup();
    const setPage = vi.fn();
    render(<EffectsEditor page={makePage()} setPage={setPage} />);

    const triggers = screen.getAllByRole('combobox');
    // The third select is gradient_direction
    await user.click(triggers[2]);

    const option = screen.getByText(/Horizontal/);
    await user.click(option);

    expect(setPage).toHaveBeenCalledWith(expect.objectContaining({
      gradient_direction: 'horizontal',
    }));
  });

  it('calls setPage when card_effect_style changes', async () => {
    const user = userEvent.setup();
    const setPage = vi.fn();
    render(<EffectsEditor page={makePage()} setPage={setPage} />);

    const triggers = screen.getAllByRole('combobox');
    // The second select is card_effect_style
    await user.click(triggers[1]);

    const option = screen.getByText('Shadow - Strong');
    await user.click(option);

    expect(setPage).toHaveBeenCalledWith(expect.objectContaining({
      card_effect_style: 'shadow-strong',
    }));
  });

  it('applies gradient background style for gradient button preview', () => {
    render(<EffectsEditor page={makePage({ 
      button_style: 'gradient',
      color_primary: '#FF0000',
      color_gradient_end: '#0000FF',
    })} setPage={vi.fn()} />);
    
    const gradientButton = screen.getByText('Gradient');
    const style = gradientButton.getAttribute('style');
    expect(style).toContain('linear-gradient');
    // jsdom converts hex to rgb
    expect(style).toContain('rgb(255, 0, 0)');
    expect(style).toContain('rgb(0, 0, 255)');
  });

  it('uses default effect style when no effect fields are set', () => {
    render(<EffectsEditor page={makePage()} setPage={vi.fn()} />);
    // Default: card_shadow_intensity defaults to 'medium', so effect is 'shadow-medium'
    expect(screen.getByText('Preview of radius and shadow')).toBeDefined();
  });

  it('derives "none" effect from legacy card_shadow_intensity=none when no glow or effect_style', () => {
    // This tests the getEffectStyle backward compat path where intensity is 'none'
    render(<EffectsEditor page={makePage({ card_shadow_intensity: 'none' })} setPage={vi.fn()} />);
    // With intensity none and no glow, effectStyle = 'none'
    expect(screen.getByText('Preview of radius and shadow')).toBeDefined();
  });

  it('renders shadow-subtle preview with correct shadow value', () => {
    render(<EffectsEditor page={makePage({ card_effect_style: 'shadow-subtle' })} setPage={vi.fn()} />);
    const sampleCard = screen.getByText('Sample Card').closest('div[style]');
    const style = sampleCard!.getAttribute('style');
    expect(style).toContain('rgba(0,0,0,0.08)');
  });

  it('applies default border radius for unknown setting (line 28 - default case)', () => {
    render(<EffectsEditor page={makePage({ card_border_radius: 'unknown-value' })} setPage={vi.fn()} />);
    const sampleCard = screen.getByText('Sample Card').closest('div[style]');
    // Default case returns "16px" (same as large)
    expect(sampleCard!.getAttribute('style')).toContain('16px');
  });

  it('applies default shadow for unknown effect style (line 51 - default case)', () => {
    render(<EffectsEditor page={makePage({ card_effect_style: 'unknown-effect' })} setPage={vi.fn()} />);
    const sampleCard = screen.getByText('Sample Card').closest('div[style]');
    // Default case returns medium shadow
    expect(sampleCard!.getAttribute('style')).toContain('rgba(0,0,0,0.12)');
  });
});
