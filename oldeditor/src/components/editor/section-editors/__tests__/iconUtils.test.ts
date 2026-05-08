import { describe, it, expect } from 'vitest';
import { getIconComponent, AVAILABLE_ICONS } from '../iconUtils';
import { Sparkles, Check, Heart } from 'lucide-react';

describe('iconUtils', () => {
  describe('getIconComponent', () => {
    it('returns Sparkles when iconName is undefined', () => {
      expect(getIconComponent()).toBe(Sparkles);
    });

    it('returns Sparkles when iconName is empty string', () => {
      expect(getIconComponent('')).toBe(Sparkles);
    });

    it('returns the correct icon for a valid name', () => {
      expect(getIconComponent('check')).toBe(Check);
      expect(getIconComponent('heart')).toBe(Heart);
    });

    it('returns Sparkles as fallback for an unknown icon name', () => {
      expect(getIconComponent('nonexistent-icon')).toBe(Sparkles);
    });
  });

  describe('AVAILABLE_ICONS', () => {
    it('contains entries with name and icon properties', () => {
      expect(AVAILABLE_ICONS.length).toBeGreaterThan(0);
      for (const entry of AVAILABLE_ICONS) {
        expect(entry).toHaveProperty('name');
        expect(entry).toHaveProperty('icon');
        expect(typeof entry.name).toBe('string');
        expect(entry.icon).toBeTruthy();
      }
    });

    it('has unique names', () => {
      const names = AVAILABLE_ICONS.map(i => i.name);
      expect(new Set(names).size).toBe(names.length);
    });
  });
});
