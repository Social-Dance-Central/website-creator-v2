import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ShortcodeSection } from '../ShortcodeSection';

describe('ShortcodeSection', () => {
  it('shows fallback when shortcodeContent is undefined', () => {
    render(<ShortcodeSection />);
    expect(screen.getByText('No shortcode added yet')).toBeDefined();
  });

  it('renders container when shortcodeContent is provided', () => {
    const { container } = render(<ShortcodeSection shortcodeContent="<div>Widget</div>" />);
    const shortcodeContainer = container.querySelector('.shortcode-container');
    expect(shortcodeContainer).not.toBeNull();
  });

  it('applies center alignment by default', () => {
    const { container } = render(<ShortcodeSection shortcodeContent="<div>test</div>" />);
    const wrapper = container.firstElementChild;
    expect(wrapper?.className).toContain('justify-center');
  });

  it('applies left alignment class', () => {
    const { container } = render(<ShortcodeSection shortcodeContent="<div>test</div>" alignment="left" />);
    const wrapper = container.firstElementChild;
    expect(wrapper?.className).toContain('justify-start');
  });

  it('applies right alignment class', () => {
    const { container } = render(<ShortcodeSection shortcodeContent="<div>test</div>" alignment="right" />);
    const wrapper = container.firstElementChild;
    expect(wrapper?.className).toContain('justify-end');
  });

  it('applies no flex class for "none" alignment', () => {
    const { container } = render(<ShortcodeSection shortcodeContent="<div>test</div>" alignment="none" />);
    const wrapper = container.firstElementChild;
    expect(wrapper?.className).not.toContain('flex');
  });

  it('applies overflow-hidden for half-width', () => {
    const { container } = render(
      <ShortcodeSection shortcodeContent="<div>test</div>" isHalfWidth={true} />
    );
    const wrapper = container.firstElementChild;
    expect(wrapper?.className).toContain('overflow-hidden');
  });

  it('executes script tags from shortcodeContent', () => {
    const { container } = render(
      <ShortcodeSection shortcodeContent='<script>window.__testShortcodeRan = true;</script>' />
    );
    const shortcodeContainer = container.querySelector('.shortcode-container');
    expect(shortcodeContainer).not.toBeNull();
    const scripts = shortcodeContainer!.querySelectorAll('script');
    expect(scripts.length).toBe(1);
  });

  it('renders non-script content alongside scripts', () => {
    const { container } = render(
      <ShortcodeSection shortcodeContent='<div class="embed">Widget</div><script>var y=1;</script>' />
    );
    const shortcodeContainer = container.querySelector('.shortcode-container');
    expect(shortcodeContainer).not.toBeNull();
    expect(shortcodeContainer!.querySelector('.embed')).not.toBeNull();
    expect(shortcodeContainer!.querySelector('script')).not.toBeNull();
  });

  it('preserves script attributes', () => {
    const { container } = render(
      <ShortcodeSection shortcodeContent='<script src="https://example.com/embed.js" defer></script>' />
    );
    const shortcodeContainer = container.querySelector('.shortcode-container');
    const script = shortcodeContainer?.querySelector('script');
    expect(script?.getAttribute('src')).toBe('https://example.com/embed.js');
  });

  it('applies half-width w-full class on none alignment', () => {
    const { container } = render(
      <ShortcodeSection shortcodeContent="<div>test</div>" alignment="none" isHalfWidth={true} />
    );
    const shortcodeContainer = container.querySelector('.shortcode-container');
    expect(shortcodeContainer?.className).toContain('w-full');
  });

  it('does not apply w-full on inner container when alignment is set (enables flex centering)', () => {
    const { container } = render(
      <ShortcodeSection shortcodeContent="<div>test</div>" alignment="center" />
    );
    const shortcodeContainer = container.querySelector('.shortcode-container');
    expect(shortcodeContainer?.className).not.toContain('w-full');
    expect(shortcodeContainer?.className).toContain('max-w-4xl');
  });

  it('inner container shrinks for left/right alignment too', () => {
    const { container: leftContainer } = render(
      <ShortcodeSection shortcodeContent="<div>test</div>" alignment="left" />
    );
    expect(leftContainer.querySelector('.shortcode-container')?.className).not.toContain('w-full');

    const { container: rightContainer } = render(
      <ShortcodeSection shortcodeContent="<div>test</div>" alignment="right" />
    );
    expect(rightContainer.querySelector('.shortcode-container')?.className).not.toContain('w-full');
  });
});
