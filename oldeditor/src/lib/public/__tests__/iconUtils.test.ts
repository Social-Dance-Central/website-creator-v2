import { describe, it, expect } from 'vitest';
import { getIconComponent } from '../iconUtils';

describe('iconUtils', () => {
  describe('getIconComponent', () => {
    it('returns Sparkles for undefined input', () => {
      const Icon = getIconComponent(undefined);
      expect(Icon).toBeDefined();
      expect(Icon.displayName).toBe('Sparkles');
    });

    it('returns Sparkles for empty string', () => {
      const Icon = getIconComponent('');
      expect(Icon.displayName).toBe('Sparkles');
    });

    it('returns Check icon for "check"', () => {
      const Icon = getIconComponent('check');
      expect(Icon.displayName).toBe('Check');
    });

    it('returns Star icon for "star"', () => {
      const Icon = getIconComponent('star');
      expect(Icon.displayName).toBe('Star');
    });

    it('returns MapPin icon for "map-pin"', () => {
      const Icon = getIconComponent('map-pin');
      expect(Icon.displayName).toBe('MapPin');
    });

    it('returns Heart icon for "heart"', () => {
      const Icon = getIconComponent('heart');
      expect(Icon.displayName).toBe('Heart');
    });

    it('returns Music icon for "music"', () => {
      const Icon = getIconComponent('music');
      expect(Icon.displayName).toBe('Music');
    });

    it('returns Calendar icon for "calendar"', () => {
      const Icon = getIconComponent('calendar');
      expect(Icon.displayName).toBe('Calendar');
    });

    it('returns Sparkles as fallback for unknown icon name', () => {
      const Icon = getIconComponent('nonexistent-icon');
      expect(Icon.displayName).toBe('Sparkles');
    });

    it('returns a valid React component', () => {
      const Icon = getIconComponent('check');
      expect(typeof Icon).toBe('object');
    });

    it('returns Zap icon for "zap"', () => {
      const Icon = getIconComponent('zap');
      expect(Icon.displayName).toBe('Zap');
    });
  });
});
