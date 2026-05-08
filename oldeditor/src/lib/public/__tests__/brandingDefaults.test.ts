import { describe, it, expect } from 'vitest';
import { SDC_DEFAULTS, hslToCSS } from '../brandingDefaults';

describe('brandingDefaults', () => {
  describe('SDC_DEFAULTS', () => {
    it('has logo path', () => {
      expect(SDC_DEFAULTS.logo).toBe('/branding/sdc-logo.png');
    });

    it('has favicon path', () => {
      expect(SDC_DEFAULTS.favicon).toBe('/branding/sdc-favicon.png');
    });

    it('has banner path', () => {
      expect(SDC_DEFAULTS.banner).toBe('/branding/sdc-banner.jpg');
    });

    it('has colors object with HSL values', () => {
      expect(SDC_DEFAULTS.colors).toBeDefined();
      expect(SDC_DEFAULTS.colors.primary).toMatch(/^\d+\s+\d+%\s+\d+%$/);
      expect(SDC_DEFAULTS.colors.accent).toMatch(/^\d+\s+\d+%\s+\d+%$/);
      expect(SDC_DEFAULTS.colors.background).toMatch(/^\d+\s+\d+%\s+\d+%$/);
    });

    it('has all required color keys', () => {
      const keys = Object.keys(SDC_DEFAULTS.colors);
      expect(keys).toContain('primary');
      expect(keys).toContain('accent');
      expect(keys).toContain('background');
      expect(keys).toContain('text');
      expect(keys).toContain('cardBackground');
    });
  });

  describe('hslToCSS', () => {
    it('wraps HSL values in hsl() function', () => {
      expect(hslToCSS('222 90% 53%')).toBe('hsl(222 90% 53%)');
    });
  });
});
