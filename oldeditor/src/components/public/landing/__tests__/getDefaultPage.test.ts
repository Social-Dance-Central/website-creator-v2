import { describe, it, expect } from 'vitest';
import { getDefaultPage } from '../getDefaultPage';

describe('getDefaultPage', () => {
  it('returns a page object with required fields', () => {
    const page = getDefaultPage();
    expect(page).toBeDefined();
    expect(page.id).toBe('default');
    expect(page.title).toBe('Social Dance Central');
    expect(page.tagline).toBe('Your Dance Journey Starts Here');
    expect(page.status).toBe('published');
  });

  it('has SDC branding defaults for logo, favicon, and hero_image', () => {
    const page = getDefaultPage();
    expect(page.logo).toContain('sdc-logo');
    expect(page.favicon).toContain('sdc-favicon');
    expect(page.hero_image).toContain('sdc-banner');
  });

  it('has color settings from SDC defaults', () => {
    const page = getDefaultPage();
    expect(page.color_primary).toBeDefined();
    expect(page.color_accent).toBeDefined();
    expect(page.color_background).toBeDefined();
    expect(page.color_text).toBeDefined();
    expect(page.color_card_background).toBeDefined();
    expect(page.color_gradient_end).toBeDefined();
  });

  it('has empty sections and social_links arrays', () => {
    const page = getDefaultPage();
    expect(page.sections).toEqual([]);
    expect(page.social_links).toEqual([]);
  });

  it('has empty owner_id', () => {
    const page = getDefaultPage();
    expect(page.owner_id).toBe('');
  });

  it('sets hero_background_type to image', () => {
    const page = getDefaultPage();
    expect(page.hero_background_type).toBe('image');
  });
});
