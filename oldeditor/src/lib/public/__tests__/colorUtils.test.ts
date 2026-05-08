import { describe, it, expect } from 'vitest';
import { toCSS, hslToHex, hexToHSLValues, toHSLValues, isHexColor, normalizeToHSL } from '../colorUtils';

describe('colorUtils', () => {
  describe('toCSS', () => {
    it('returns transparent for undefined input', () => {
      expect(toCSS(undefined)).toBe('transparent');
    });

    it('returns transparent for falsy values', () => {
      expect(toCSS('')).toBe('transparent');
      expect(toCSS(undefined)).toBe('transparent');
    });

    it('returns HEX colors as-is', () => {
      expect(toCSS('#3B82F6')).toBe('#3B82F6');
      expect(toCSS('#fff')).toBe('#fff');
      expect(toCSS('#000000')).toBe('#000000');
    });

    it('wraps HSL values with hsl()', () => {
      expect(toCSS('222 47% 50%')).toBe('hsl(222 47% 50%)');
      expect(toCSS('0 0% 100%')).toBe('hsl(0 0% 100%)');
      expect(toCSS('360 100% 50%')).toBe('hsl(360 100% 50%)');
    });

    it('handles HSL values without percentage signs', () => {
      expect(toCSS('222 47 50')).toBe('hsl(222 47 50)');
    });
  });

  describe('hslToHex', () => {
    it('converts white HSL to white HEX', () => {
      const result = hslToHex('0 0% 100%');
      expect(result.toLowerCase()).toBe('#ffffff');
    });

    it('converts black HSL to black HEX', () => {
      const result = hslToHex('0 0% 0%');
      expect(result.toLowerCase()).toBe('#000000');
    });

    it('converts blue HSL to blue HEX', () => {
      const result = hslToHex('217 91% 60%');
      // Should be close to #3B82F6
      expect(result).toMatch(/^#[0-9a-fA-F]{6}$/);
    });

    it('converts red HSL to red HEX', () => {
      const result = hslToHex('0 100% 50%');
      expect(result.toLowerCase()).toBe('#ff0000');
    });

    it('converts green HSL to green HEX', () => {
      const result = hslToHex('120 100% 50%');
      expect(result.toLowerCase()).toBe('#00ff00');
    });

    it('converts pure blue HSL to blue HEX', () => {
      const result = hslToHex('240 100% 50%');
      expect(result.toLowerCase()).toBe('#0000ff');
    });

    it('handles mid-gray correctly', () => {
      const result = hslToHex('0 0% 50%');
      // Should be around #808080
      expect(result.toLowerCase()).toMatch(/^#[78][0-9a-f][78][0-9a-f][78][0-9a-f]$/);
    });
  });

  describe('hexToHSLValues', () => {
    it('converts white HEX to HSL values', () => {
      const result = hexToHSLValues('#FFFFFF');
      expect(result).toContain('100%'); // lightness should be 100%
    });

    it('converts black HEX to HSL values', () => {
      const result = hexToHSLValues('#000000');
      expect(result).toContain('0%'); // lightness should be 0%
    });

    it('converts red HEX to HSL values', () => {
      const result = hexToHSLValues('#FF0000');
      expect(result).toMatch(/^0\s+100%\s+50%$/);
    });

    it('converts green HEX to HSL values', () => {
      const result = hexToHSLValues('#00FF00');
      expect(result).toMatch(/^120\s+100%\s+50%$/);
    });

    it('converts blue HEX to HSL values', () => {
      const result = hexToHSLValues('#0000FF');
      expect(result).toMatch(/^240\s+100%\s+50%$/);
    });

    it('handles HEX without # prefix', () => {
      const result = hexToHSLValues('FF0000');
      expect(result).toMatch(/^0\s+100%\s+50%$/);
    });

    it('returns HSL values in correct format', () => {
      const result = hexToHSLValues('#3B82F6');
      // Should match "H S% L%" format
      expect(result).toMatch(/^\d+\s+\d+%\s+\d+%$/);
    });
  });

  describe('toHSLValues', () => {
    it('returns undefined for undefined input', () => {
      expect(toHSLValues(undefined)).toBeUndefined();
    });

    it('returns undefined for falsy values', () => {
      expect(toHSLValues('')).toBeUndefined();
      expect(toHSLValues(undefined)).toBeUndefined();
    });

    it('returns HSL values as-is (no # prefix)', () => {
      expect(toHSLValues('222 47% 50%')).toBe('222 47% 50%');
    });

    it('converts HEX to HSL values', () => {
      const result = toHSLValues('#3B82F6');
      expect(result).toMatch(/^\d+\s+\d+%\s+\d+%$/);
    });

    it('converts white HEX correctly', () => {
      const result = toHSLValues('#FFFFFF');
      expect(result).toContain('100%');
    });

    it('converts black HEX correctly', () => {
      const result = toHSLValues('#000000');
      expect(result).toContain('0%');
    });
  });

  describe('Round-trip conversions', () => {
    it('HEX -> HSL -> HEX maintains approximate value for red', () => {
      const original = '#FF0000';
      const hsl = hexToHSLValues(original);
      const backToHex = hslToHex(hsl);
      expect(backToHex.toLowerCase()).toBe(original.toLowerCase());
    });

    it('HEX -> HSL -> HEX maintains approximate value for green', () => {
      const original = '#00FF00';
      const hsl = hexToHSLValues(original);
      const backToHex = hslToHex(hsl);
      expect(backToHex.toLowerCase()).toBe(original.toLowerCase());
    });

    it('HEX -> HSL -> HEX maintains approximate value for blue', () => {
      const original = '#0000FF';
      const hsl = hexToHSLValues(original);
      const backToHex = hslToHex(hsl);
      expect(backToHex.toLowerCase()).toBe(original.toLowerCase());
    });

    it('HEX -> HSL -> HEX maintains approximate value for white', () => {
      const original = '#FFFFFF';
      const hsl = hexToHSLValues(original);
      const backToHex = hslToHex(hsl);
      expect(backToHex.toLowerCase()).toBe(original.toLowerCase());
    });

    it('HEX -> HSL -> HEX maintains approximate value for black', () => {
      const original = '#000000';
      const hsl = hexToHSLValues(original);
      const backToHex = hslToHex(hsl);
      expect(backToHex.toLowerCase()).toBe(original.toLowerCase());
    });
  });

  // --- Coverage for lines 105-107 (isHexColor) ---
  describe('isHexColor', () => {
    it('returns true for 6-digit hex with #', () => {
      expect(isHexColor('#3B82F6')).toBe(true);
    });

    it('returns true for 6-digit hex without #', () => {
      expect(isHexColor('3B82F6')).toBe(true);
    });

    it('returns true for 3-digit hex with #', () => {
      expect(isHexColor('#abc')).toBe(true);
    });

    it('returns true for 3-digit hex without #', () => {
      expect(isHexColor('abc')).toBe(true);
    });

    it('returns true for lowercase hex', () => {
      expect(isHexColor('#aabbcc')).toBe(true);
    });

    it('returns true for uppercase hex', () => {
      expect(isHexColor('#AABBCC')).toBe(true);
    });

    it('returns false for HSL string', () => {
      expect(isHexColor('222 47% 50%')).toBe(false);
    });

    it('returns false for empty string', () => {
      expect(isHexColor('')).toBe(false);
    });

    it('returns false for random text', () => {
      expect(isHexColor('not-a-color')).toBe(false);
    });

    it('returns false for hex with invalid characters', () => {
      expect(isHexColor('#GGHHII')).toBe(false);
    });

    it('returns false for 4-digit value', () => {
      expect(isHexColor('#abcd')).toBe(false);
    });
  });

  // --- Coverage for lines 117-121 (normalizeToHSL) ---
  describe('normalizeToHSL', () => {
    it('returns fallback when value is undefined', () => {
      expect(normalizeToHSL(undefined, '0 0% 100%')).toBe('0 0% 100%');
    });

    it('returns fallback when value is empty string', () => {
      expect(normalizeToHSL('', '222 47% 50%')).toBe('222 47% 50%');
    });

    it('converts hex value to HSL', () => {
      const result = normalizeToHSL('#FF0000', '0 0% 0%');
      expect(result).toMatch(/^0\s+100%\s+50%$/);
    });

    it('returns HSL value as-is when not hex', () => {
      expect(normalizeToHSL('222 47% 50%', '0 0% 0%')).toBe('222 47% 50%');
    });

    it('converts white hex to HSL', () => {
      const result = normalizeToHSL('#FFFFFF', '0 0% 0%');
      expect(result).toContain('100%');
    });

    it('converts 6-digit hex without # to HSL', () => {
      const result = normalizeToHSL('FF0000', '0 0% 0%');
      expect(result).toMatch(/^0\s+100%\s+50%$/);
    });
  });

  describe('Edge cases', () => {
    it('handles lowercase HEX', () => {
      expect(toCSS('#aabbcc')).toBe('#aabbcc');
    });

    it('handles mixed case HEX', () => {
      expect(toCSS('#AaBbCc')).toBe('#AaBbCc');
    });

    it('handles 3-digit HEX', () => {
      expect(toCSS('#abc')).toBe('#abc');
    });

    it('handles HSL with spaces', () => {
      expect(toCSS('  222 47% 50%  '.trim())).toBe('hsl(222 47% 50%)');
    });
  });
});
