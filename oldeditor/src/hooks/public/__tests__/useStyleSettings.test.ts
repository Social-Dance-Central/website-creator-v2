import { describe, it, expect } from 'vitest';
import { useStyleSettings } from '../useStyleSettings';

describe('useStyleSettings', () => {
  it('returns all default values for empty page', () => {
    const result = useStyleSettings({});
    expect(result.animationStyle).toBe('normal');
    expect(result.animationSpeed).toBe('normal');
    expect(result.ctaAnimationType).toBe('pulse-glow');
    expect(result.sectionAnimationType).toBe('fade-up');
    expect(result.cardBorderRadius).toBe('large');
    expect(result.cardShadowIntensity).toBe('medium');
    expect(result.gradientDirection).toBe('diagonal');
    expect(result.buttonStyle).toBe('solid');
    expect(result.fontHeading).toBe('Outfit');
    expect(result.fontBody).toBe('Inter');
  });

  it('maps page fields to style settings', () => {
    const page = {
      animation_style: 'none',
      animation_speed: 'fast',
      cta_animation_type: 'shake',
      section_animation_type: 'zoom-in',
      card_border_radius: 'small',
      card_shadow_intensity: 'heavy',
      gradient_direction: 'horizontal',
      button_style: 'outline',
      font_heading: 'Roboto',
      font_body: 'Open Sans',
    };
    const result = useStyleSettings(page as any);
    expect(result.animationStyle).toBe('none');
    expect(result.animationSpeed).toBe('fast');
    expect(result.ctaAnimationType).toBe('shake');
    expect(result.sectionAnimationType).toBe('zoom-in');
    expect(result.cardBorderRadius).toBe('small');
    expect(result.cardShadowIntensity).toBe('heavy');
    expect(result.gradientDirection).toBe('horizontal');
    expect(result.buttonStyle).toBe('outline');
    expect(result.fontHeading).toBe('Roboto');
    expect(result.fontBody).toBe('Open Sans');
  });

  it('uses defaults for undefined fields', () => {
    const page = { animation_style: 'none' };
    const result = useStyleSettings(page as any);
    expect(result.animationStyle).toBe('none');
    expect(result.animationSpeed).toBe('normal'); // default
  });

  it('uses defaults for empty string fields', () => {
    const page = { animation_style: '' };
    const result = useStyleSettings(page as any);
    expect(result.animationStyle).toBe('normal'); // default for falsy
  });

  it('returns consistent shape', () => {
    const result = useStyleSettings({});
    expect(Object.keys(result).sort()).toEqual([
      'animationSpeed',
      'animationStyle',
      'buttonStyle',
      'cardBorderRadius',
      'cardShadowIntensity',
      'ctaAnimationType',
      'fontBody',
      'fontHeading',
      'gradientDirection',
      'sectionAnimationType',
    ]);
  });

  it('handles null-ish page values gracefully', () => {
    const page = { animation_style: null, font_heading: undefined };
    const result = useStyleSettings(page as any);
    expect(result.animationStyle).toBe('normal');
    expect(result.fontHeading).toBe('Outfit');
  });

  it('preserves custom font values', () => {
    const page = { font_heading: 'Playfair Display', font_body: 'Lato' };
    const result = useStyleSettings(page as any);
    expect(result.fontHeading).toBe('Playfair Display');
    expect(result.fontBody).toBe('Lato');
  });
});
