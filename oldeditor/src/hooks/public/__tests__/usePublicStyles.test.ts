import { describe, it, expect } from 'vitest';
import { usePublicStyles } from '../usePublicStyles';
import { StyleSettings } from '@/types/page';

const defaultSettings: StyleSettings = {
  animationStyle: 'normal',
  animationSpeed: 'normal',
  sectionAnimationType: 'fade-up',
  ctaAnimationType: 'pulse-glow',
  cardBorderRadius: 'large',
  cardShadowIntensity: 'medium',
  gradientDirection: 'diagonal',
  buttonStyle: 'solid',
  fontHeading: 'Inter',
  fontBody: 'Inter',
};

const defaultColors = {
  accent: '188 85% 43%',
  primary: '222 47% 50%',
  gradientEnd: '330 81% 60%',
  buttonText: '#FFFFFF',
};

describe('usePublicStyles', () => {
  describe('getAnimationSpeedClass', () => {
    it('returns empty string when animation style is none', () => {
      const settings = { ...defaultSettings, animationStyle: 'none' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getAnimationSpeedClass()).toBe('');
    });

    it('returns animation-slow for slow speed', () => {
      const settings = { ...defaultSettings, animationSpeed: 'slow' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getAnimationSpeedClass()).toBe('animation-slow');
    });

    it('returns animation-fast for fast speed', () => {
      const settings = { ...defaultSettings, animationSpeed: 'fast' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getAnimationSpeedClass()).toBe('animation-fast');
    });

    it('returns empty string for normal speed', () => {
      const settings = { ...defaultSettings, animationSpeed: 'normal' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getAnimationSpeedClass()).toBe('');
    });
  });

  describe('getSectionAnimationClass', () => {
    it('returns empty string when animation style is none', () => {
      const settings = { ...defaultSettings, animationStyle: 'none' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getSectionAnimationClass()).toBe('');
    });

    it('returns correct class for fade-in', () => {
      const settings = { ...defaultSettings, sectionAnimationType: 'fade-in' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getSectionAnimationClass()).toBe('animate-fade-in');
    });

    it('returns correct class for slide-left', () => {
      const settings = { ...defaultSettings, sectionAnimationType: 'slide-left' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getSectionAnimationClass()).toBe('animate-slide-in-left');
    });

    it('returns correct class for slide-right', () => {
      const settings = { ...defaultSettings, sectionAnimationType: 'slide-right' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getSectionAnimationClass()).toBe('animate-slide-in-right');
    });

    it('returns correct class for zoom-in', () => {
      const settings = { ...defaultSettings, sectionAnimationType: 'zoom-in' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getSectionAnimationClass()).toBe('animate-zoom-in');
    });

    it('returns fade-in-up as default', () => {
      const settings = { ...defaultSettings, sectionAnimationType: 'fade-up' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getSectionAnimationClass()).toBe('animate-fade-in-up');
    });
  });

  describe('getCtaAnimationClass', () => {
    it('returns empty string when animation style is none', () => {
      const settings = { ...defaultSettings, animationStyle: 'none' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getCtaAnimationClass()).toBe('');
    });

    it('returns correct class for pulse', () => {
      const settings = { ...defaultSettings, ctaAnimationType: 'pulse' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getCtaAnimationClass()).toBe('animate-pulse');
    });

    it('returns correct class for bounce', () => {
      const settings = { ...defaultSettings, ctaAnimationType: 'bounce' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getCtaAnimationClass()).toBe('animate-bounce');
    });

    it('returns correct class for shake', () => {
      const settings = { ...defaultSettings, ctaAnimationType: 'shake' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getCtaAnimationClass()).toBe('animate-shake');
    });

    it('returns correct class for heartbeat', () => {
      const settings = { ...defaultSettings, ctaAnimationType: 'heartbeat' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getCtaAnimationClass()).toBe('animate-heartbeat');
    });

    it('returns pulse-glow as default', () => {
      const settings = { ...defaultSettings, ctaAnimationType: 'pulse-glow' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getCtaAnimationClass()).toBe('animate-pulse-glow');
    });
  });

  describe('getBorderRadiusValue', () => {
    it('returns 0px for none', () => {
      const settings = { ...defaultSettings, cardBorderRadius: 'none' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getBorderRadiusValue()).toBe('0px');
    });

    it('returns 4px for small', () => {
      const settings = { ...defaultSettings, cardBorderRadius: 'small' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getBorderRadiusValue()).toBe('4px');
    });

    it('returns 8px for medium', () => {
      const settings = { ...defaultSettings, cardBorderRadius: 'medium' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getBorderRadiusValue()).toBe('8px');
    });

    it('returns 16px for large', () => {
      const settings = { ...defaultSettings, cardBorderRadius: 'large' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getBorderRadiusValue()).toBe('16px');
    });
  });

  describe('getShadowValue', () => {
    it('returns none for none', () => {
      const settings = { ...defaultSettings, cardShadowIntensity: 'none' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getShadowValue()).toBe('none');
    });

    it('returns subtle shadow', () => {
      const settings = { ...defaultSettings, cardShadowIntensity: 'subtle' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getShadowValue()).toBe('0 2px 8px rgba(0,0,0,0.08)');
    });

    it('returns medium shadow', () => {
      const settings = { ...defaultSettings, cardShadowIntensity: 'medium' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getShadowValue()).toBe('0 4px 16px rgba(0,0,0,0.12)');
    });

    it('returns strong shadow', () => {
      const settings = { ...defaultSettings, cardShadowIntensity: 'strong' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getShadowValue()).toBe('0 8px 32px rgba(0,0,0,0.2)');
    });
  });

  describe('getGradientStyle', () => {
    it('returns horizontal gradient', () => {
      const settings = { ...defaultSettings, gradientDirection: 'horizontal' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getGradientStyle('#ff0000', '#00ff00')).toBe('linear-gradient(90deg, #ff0000, #00ff00)');
    });

    it('returns vertical gradient', () => {
      const settings = { ...defaultSettings, gradientDirection: 'vertical' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getGradientStyle('#ff0000', '#00ff00')).toBe('linear-gradient(180deg, #ff0000, #00ff00)');
    });

    it('returns radial gradient', () => {
      const settings = { ...defaultSettings, gradientDirection: 'radial' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getGradientStyle('#ff0000', '#00ff00')).toBe('radial-gradient(circle, #ff0000, #00ff00)');
    });

    it('returns diagonal gradient as default', () => {
      const settings = { ...defaultSettings, gradientDirection: 'diagonal' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getGradientStyle('#ff0000', '#00ff00')).toBe('linear-gradient(135deg, #ff0000, #00ff00)');
    });
  });

  describe('getButtonStyle', () => {
    it('returns outline style', () => {
      const settings = { ...defaultSettings, buttonStyle: 'outline' };
      const styles = usePublicStyles(settings, defaultColors);
      const buttonStyle = styles.getButtonStyle();

      expect(buttonStyle.backgroundColor).toBe('transparent');
      expect(buttonStyle.border).toContain('2px solid');
    });

    it('returns gradient style', () => {
      const settings = { ...defaultSettings, buttonStyle: 'gradient' };
      const styles = usePublicStyles(settings, defaultColors);
      const buttonStyle = styles.getButtonStyle();

      expect(buttonStyle.background).toContain('linear-gradient');
      expect(buttonStyle.color).toBe('#FFFFFF');
    });

    it('returns solid style as default', () => {
      const settings = { ...defaultSettings, buttonStyle: 'solid' };
      const styles = usePublicStyles(settings, defaultColors);
      const buttonStyle = styles.getButtonStyle();

      expect(buttonStyle.backgroundColor).toBeDefined();
      expect(buttonStyle.color).toBe('#FFFFFF');
    });
  });

  describe('edge cases for section animation "none"', () => {
    it('returns empty string when sectionAnimationType is none', () => {
      const settings = { ...defaultSettings, sectionAnimationType: 'none' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getSectionAnimationClass()).toBe('');
    });
  });

  describe('edge cases for CTA animation "none"', () => {
    it('returns empty string when ctaAnimationType is none', () => {
      const settings = { ...defaultSettings, ctaAnimationType: 'none' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getCtaAnimationClass()).toBe('');
    });
  });

  describe('edge cases for border radius', () => {
    it('returns 16px for unknown/default value', () => {
      const settings = { ...defaultSettings, cardBorderRadius: 'unknown-value' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getBorderRadiusValue()).toBe('16px');
    });
  });

  describe('edge cases for shadow', () => {
    it('returns medium shadow for unknown/default value', () => {
      const settings = { ...defaultSettings, cardShadowIntensity: 'unknown-value' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getShadowValue()).toBe('0 4px 16px rgba(0,0,0,0.12)');
    });
  });

  describe('edge cases for gradient direction', () => {
    it('returns diagonal gradient for unknown/default value', () => {
      const settings = { ...defaultSettings, gradientDirection: 'unknown-value' };
      const styles = usePublicStyles(settings, defaultColors);
      expect(styles.getGradientStyle('#a', '#b')).toBe('linear-gradient(135deg, #a, #b)');
    });
  });
});
