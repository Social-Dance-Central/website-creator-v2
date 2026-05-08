import { describe, it, expect } from 'vitest';
import { SUPPORTED_LANGUAGES, getLanguageByCode, getLanguageDisplay } from '../languages';

describe('languages', () => {
  describe('SUPPORTED_LANGUAGES', () => {
    it('is a non-empty array', () => {
      expect(Array.isArray(SUPPORTED_LANGUAGES)).toBe(true);
      expect(SUPPORTED_LANGUAGES.length).toBeGreaterThan(0);
    });

    it('each language has required fields', () => {
      for (const lang of SUPPORTED_LANGUAGES) {
        expect(lang).toHaveProperty('code');
        expect(lang).toHaveProperty('name');
        expect(lang).toHaveProperty('nativeName');
        expect(lang).toHaveProperty('flag');
        expect(typeof lang.code).toBe('string');
        expect(typeof lang.name).toBe('string');
        expect(lang.code.length).toBeGreaterThan(0);
      }
    });

    it('includes English', () => {
      const en = SUPPORTED_LANGUAGES.find((l) => l.code === 'en');
      expect(en).toBeDefined();
      expect(en!.name).toBe('English');
    });
  });

  describe('getLanguageByCode', () => {
    it('returns language for valid code', () => {
      const result = getLanguageByCode('en');
      expect(result).toBeDefined();
      expect(result!.name).toBe('English');
    });

    it('returns undefined for invalid code', () => {
      expect(getLanguageByCode('xx')).toBeUndefined();
    });

    it('returns Spanish for "es"', () => {
      const result = getLanguageByCode('es');
      expect(result).toBeDefined();
      expect(result!.name).toBe('Spanish');
    });

    it('returns Catalan for "ca" with a custom flagImage', () => {
      const result = getLanguageByCode('ca');
      expect(result).toBeDefined();
      expect(result!.name).toBe('Catalan');
      expect(result!.nativeName).toBe('Català');
      expect(result!.flagImage).toBe('/branding/flag-ca.png');
    });
  });

  describe('getLanguageDisplay', () => {
    it('returns flag and native name for valid code', () => {
      const result = getLanguageDisplay('en');
      expect(result).toContain('English');
    });

    it('returns uppercase code for unknown language', () => {
      expect(getLanguageDisplay('xx')).toBe('XX');
    });
  });
});
