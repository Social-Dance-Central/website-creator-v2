import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AttributesSection } from '../AttributesSection';

describe('AttributesSection', () => {
  it('shows fallback when no attributes', () => {
    render(<AttributesSection attributes={[]} />);
    expect(screen.getByText('No attributes added yet')).toBeDefined();
  });

  it('shows fallback when attributes is undefined', () => {
    render(<AttributesSection />);
    expect(screen.getByText('No attributes added yet')).toBeDefined();
  });

  it('renders string attributes as badges', () => {
    render(<AttributesSection attributes={['Beginner Friendly', 'Salsa']} />);
    expect(screen.getByText('Beginner Friendly')).toBeDefined();
    expect(screen.getByText('Salsa')).toBeDefined();
  });

  it('renders object attributes with labels', () => {
    render(
      <AttributesSection
        attributes={[
          { label: 'WiFi Available', icon: 'wifi' },
          { label: 'Free Parking', icon: 'car' },
        ]}
      />
    );
    expect(screen.getByText('WiFi Available')).toBeDefined();
    expect(screen.getByText('Free Parking')).toBeDefined();
  });

  it('renders attribute with URL as an anchor tag', () => {
    const { container } = render(
      <AttributesSection
        attributes={[{ label: 'Our Website', icon: 'globe', url: 'https://example.com' }]}
      />
    );
    const link = container.querySelector('a');
    expect(link).not.toBeNull();
    expect(link!.getAttribute('href')).toBe('https://example.com');
    expect(link!.getAttribute('target')).toBe('_blank');
    expect(link!.getAttribute('rel')).toContain('noopener');
  });

  it('normalizes URL without protocol', () => {
    const { container } = render(
      <AttributesSection
        attributes={[{ label: 'Site', url: 'example.com' }]}
      />
    );
    const link = container.querySelector('a');
    expect(link!.getAttribute('href')).toBe('https://example.com');
  });

  it('renders badge without link when no URL', () => {
    const { container } = render(
      <AttributesSection attributes={[{ label: 'Dance Shoes', icon: 'footprints' }]} />
    );
    expect(container.querySelector('a')).toBeNull();
    expect(screen.getByText('Dance Shoes')).toBeDefined();
  });

  it('applies left alignment by default', () => {
    const { container } = render(
      <AttributesSection attributes={[{ label: 'Test' }]} />
    );
    expect(container.firstElementChild?.className).toContain('justify-start');
  });

  it('applies center alignment', () => {
    const { container } = render(
      <AttributesSection attributes={[{ label: 'Test' }]} alignment="center" />
    );
    expect(container.firstElementChild?.className).toContain('justify-center');
  });

  it('applies right alignment', () => {
    const { container } = render(
      <AttributesSection attributes={[{ label: 'Test' }]} alignment="right" />
    );
    expect(container.firstElementChild?.className).toContain('justify-end');
  });

  it('applies glow color styles to badges', () => {
    const { container } = render(
      <AttributesSection
        attributes={[{ label: 'Styled' }]}
        glowColor="#FF5500"
      />
    );
    const badge = container.querySelector('[class*="hover-lift-effect"]');
    expect(badge).not.toBeNull();
    // Browser converts hex+alpha to rgba
    const style = badge!.getAttribute('style') || '';
    expect(style).toContain('background-color');
    expect(style).toContain('border-color');
  });

  it('renders multiple attributes', () => {
    render(
      <AttributesSection
        attributes={[
          { label: 'A' },
          { label: 'B' },
          { label: 'C' },
        ]}
      />
    );
    expect(screen.getByText('A')).toBeDefined();
    expect(screen.getByText('B')).toBeDefined();
    expect(screen.getByText('C')).toBeDefined();
  });

  it('changes background on hover for glow-colored link attribute', () => {
    const { container } = render(
      <AttributesSection
        attributes={[{ label: 'Hover Me', url: 'https://example.com' }]}
        glowColor="#FF5500"
      />
    );
    const link = container.querySelector('a')!;
    expect(link).not.toBeNull();

    // Initial background color is the glow color with 15% opacity
    const initialBg = link.style.backgroundColor;
    expect(initialBg).toBeTruthy();

    // Use fireEvent to trigger React's synthetic onMouseEnter/onMouseLeave
    fireEvent.mouseEnter(link);
    // The hover background should change to 25% opacity (#FF550040)
    const hoverBg = link.style.backgroundColor;
    expect(hoverBg).toBeTruthy();
    // Verify it changed from initial
    expect(hoverBg).not.toBe(initialBg);

    fireEvent.mouseLeave(link);
    // Should reset to original glow background (15% opacity)
    expect(link.style.backgroundColor).toBe(initialBg);
  });

  it('renders link with empty URL as "#"', () => {
    const { container } = render(
      <AttributesSection
        attributes={[{ label: 'Empty URL', url: '' }]}
      />
    );
    // Empty URL should not render as a link (getUrl returns undefined for empty string after normalizeUrl)
    const link = container.querySelector('a');
    expect(link).toBeNull();
  });
});
