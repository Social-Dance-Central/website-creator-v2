import { describe, it, expect } from 'vitest';
import { useEffectiveColors } from '../useEffectiveColors';
import { SDC_DEFAULTS } from '@/lib/public/brandingDefaults';

describe('useEffectiveColors', () => {
  it('returns SDC defaults when page has no custom colors', () => {
    const page = {};
    const colors = useEffectiveColors(page);

    expect(colors.logo).toBe(SDC_DEFAULTS.logo);
    expect(colors.banner).toBe(SDC_DEFAULTS.banner);
    expect(colors.heroImage).toBe(SDC_DEFAULTS.banner);
    expect(colors.primary).toBe(SDC_DEFAULTS.colors.primary);
    expect(colors.accent).toBe(SDC_DEFAULTS.colors.accent);
    expect(colors.background).toBe(SDC_DEFAULTS.colors.background);
    expect(colors.gradientEnd).toBe(SDC_DEFAULTS.colors.gradientEnd);
    expect(colors.text).toBe(SDC_DEFAULTS.colors.text);
    expect(colors.cardBg).toBe(SDC_DEFAULTS.colors.cardBackground);
  });

  it('returns custom colors when page has them', () => {
    const page = {
      logo: '/custom-logo.png',
      banner: '/custom-banner.jpg',
      hero_image: '/custom-hero.jpg',
      color_primary: '200 50% 50%',
      color_accent: '150 60% 40%',
      color_background: '220 30% 10%',
      color_gradient_end: '300 70% 60%',
      color_text: '0 0% 100%',
      color_card_background: '210 25% 20%',
    };
    const colors = useEffectiveColors(page);

    expect(colors.logo).toBe('/custom-logo.png');
    expect(colors.banner).toBe('/custom-banner.jpg');
    expect(colors.heroImage).toBe('/custom-hero.jpg');
    expect(colors.primary).toBe('200 50% 50%');
    expect(colors.accent).toBe('150 60% 40%');
    expect(colors.background).toBe('220 30% 10%');
    expect(colors.gradientEnd).toBe('300 70% 60%');
    expect(colors.text).toBe('0 0% 100%');
    expect(colors.cardBg).toBe('210 25% 20%');
  });

  it('returns default values for optional color fields', () => {
    const page = {};
    const colors = useEffectiveColors(page);

    expect(colors.secondaryText).toBe(SDC_DEFAULTS.colors.secondaryText);
    expect(colors.heroOverlay).toBe(SDC_DEFAULTS.colors.heroOverlay);
    expect(colors.buttonText).toBe(SDC_DEFAULTS.colors.buttonText);
    expect(colors.link).toBe(SDC_DEFAULTS.colors.link);
    expect(colors.footerBg).toBe(SDC_DEFAULTS.colors.footerBg);
    expect(colors.border).toBe(SDC_DEFAULTS.colors.border);
  });

  it('uses primary color as glow fallback when no glow color set', () => {
    const page = {
      color_primary: '200 50% 50%',
    };
    const colors = useEffectiveColors(page);

    expect(colors.glow).toBe('200 50% 50%');
  });

  it('uses custom glow color when set', () => {
    const page = {
      color_primary: '200 50% 50%',
      color_glow: '100 80% 60%',
    };
    const colors = useEffectiveColors(page);

    expect(colors.glow).toBe('100 80% 60%');
  });

  it('handles partial page data correctly', () => {
    const page = {
      logo: '/my-logo.png',
      color_accent: '180 70% 50%',
    };
    const colors = useEffectiveColors(page);

    expect(colors.logo).toBe('/my-logo.png');
    expect(colors.accent).toBe('180 70% 50%');
    expect(colors.banner).toBe(SDC_DEFAULTS.banner);
    expect(colors.primary).toBe(SDC_DEFAULTS.colors.primary);
  });
});
