import { describe, it, expect } from 'vitest';
import { VALID_TYPES, VALID_LAYOUTS } from '../types';

describe('CSV types constants', () => {
  it('VALID_TYPES contains expected section types', () => {
    expect(VALID_TYPES).toContain('about');
    expect(VALID_TYPES).toContain('highlights');
    expect(VALID_TYPES).toContain('location');
    expect(VALID_TYPES).toContain('gallery');
    expect(VALID_TYPES).toContain('pricing');
    expect(VALID_TYPES).toContain('form');
    expect(VALID_TYPES).toContain('button');
    expect(VALID_TYPES).toContain('countdown');
    expect(VALID_TYPES).toContain('shortcode');
  });

  it('VALID_TYPES has 20 entries', () => {
    expect(VALID_TYPES.length).toBe(20);
  });

  it('VALID_LAYOUTS contains card, card-half, and full-width', () => {
    expect(VALID_LAYOUTS).toContain('card');
    expect(VALID_LAYOUTS).toContain('card-half');
    expect(VALID_LAYOUTS).toContain('full-width');
  });

  it('VALID_LAYOUTS has exactly 3 entries', () => {
    expect(VALID_LAYOUTS.length).toBe(3);
  });
});
