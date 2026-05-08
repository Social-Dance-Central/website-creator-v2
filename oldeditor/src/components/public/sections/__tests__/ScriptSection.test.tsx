import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ScriptSection } from '../ScriptSection';

describe('ScriptSection', () => {
  it('shows fallback when scriptContent is undefined', () => {
    render(<ScriptSection />);
    expect(screen.getByText('No script added yet')).toBeDefined();
  });

  it('renders container when scriptContent is provided', () => {
    const { container } = render(<ScriptSection scriptContent="<div>Hello</div>" />);
    const scriptContainer = container.querySelector('.script-container');
    expect(scriptContainer).not.toBeNull();
  });

  it('applies center alignment by default', () => {
    const { container } = render(<ScriptSection scriptContent="<div>test</div>" />);
    const wrapper = container.firstElementChild;
    expect(wrapper?.className).toContain('justify-center');
  });

  it('applies left alignment class', () => {
    const { container } = render(<ScriptSection scriptContent="<div>test</div>" alignment="left" />);
    const wrapper = container.firstElementChild;
    expect(wrapper?.className).toContain('justify-start');
  });

  it('applies right alignment class', () => {
    const { container } = render(<ScriptSection scriptContent="<div>test</div>" alignment="right" />);
    const wrapper = container.firstElementChild;
    expect(wrapper?.className).toContain('justify-end');
  });

  it('applies no flex class for "none" alignment', () => {
    const { container } = render(<ScriptSection scriptContent="<div>test</div>" alignment="none" />);
    const wrapper = container.firstElementChild;
    expect(wrapper?.className).not.toContain('flex');
    expect(wrapper?.className).not.toContain('justify-');
  });

  it('applies overflow-hidden for half-width', () => {
    const { container } = render(
      <ScriptSection scriptContent="<div>test</div>" isHalfWidth={true} />
    );
    const wrapper = container.firstElementChild;
    expect(wrapper?.className).toContain('overflow-hidden');
  });

  it('executes script tags from scriptContent', () => {
    const { container } = render(
      <ScriptSection scriptContent='<script>window.__testScriptRan = true;</script>' />
    );
    const scriptContainer = container.querySelector('.script-container');
    expect(scriptContainer).not.toBeNull();
    // The script tag should be appended
    const scripts = scriptContainer!.querySelectorAll('script');
    expect(scripts.length).toBe(1);
  });

  it('renders non-script content alongside scripts', () => {
    const { container } = render(
      <ScriptSection scriptContent='<div class="widget">Hello</div><script>var x=1;</script>' />
    );
    const scriptContainer = container.querySelector('.script-container');
    expect(scriptContainer).not.toBeNull();
    // Non-script content wrapper should be present
    expect(scriptContainer!.querySelector('.widget')).not.toBeNull();
    // Script should also be present
    expect(scriptContainer!.querySelector('script')).not.toBeNull();
  });

  it('preserves script attributes', () => {
    const { container } = render(
      <ScriptSection scriptContent='<script src="https://example.com/widget.js" async></script>' />
    );
    const scriptContainer = container.querySelector('.script-container');
    const script = scriptContainer?.querySelector('script');
    expect(script?.getAttribute('src')).toBe('https://example.com/widget.js');
  });

  it('applies half-width w-full class on none alignment', () => {
    const { container } = render(
      <ScriptSection scriptContent="<div>test</div>" alignment="none" isHalfWidth={true} />
    );
    const scriptContainer = container.querySelector('.script-container');
    expect(scriptContainer?.className).toContain('w-full');
  });
});
