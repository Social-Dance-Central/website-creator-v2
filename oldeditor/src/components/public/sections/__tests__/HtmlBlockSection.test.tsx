import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HtmlBlockSection } from '../HtmlBlockSection';

describe('HtmlBlockSection', () => {
  it('renders empty state when no htmlContent', () => {
    const { container } = render(<HtmlBlockSection />);
    // Default alignment is "center", should use flex wrapper
    expect(container.querySelector('.justify-center')).toBeTruthy();
    expect(screen.getByText('No HTML content added yet')).toBeDefined();
  });

  it('renders sanitized HTML content (lines 25-27)', () => {
    const { container } = render(
      <HtmlBlockSection htmlContent="<p>Hello <strong>World</strong></p>" />
    );
    const contentDiv = container.querySelector('.html-block-content');
    expect(contentDiv).toBeTruthy();
    expect(contentDiv?.innerHTML).toContain('<p>Hello <strong>World</strong></p>');
  });

  it('renders with alignment "none" (lines 35-36 - no flex wrapper)', () => {
    const { container } = render(
      <HtmlBlockSection alignment="none" htmlContent="<p>Content</p>" />
    );
    // "none" alignment should NOT use flex wrapper
    expect(container.querySelector('.justify-center')).toBeNull();
    expect(container.querySelector('.justify-start')).toBeNull();
    expect(container.querySelector('.justify-end')).toBeNull();
    expect(container.querySelector('.html-block-content')).toBeTruthy();
  });

  it('renders with alignment "none" and no content (line 37 - empty state)', () => {
    const { container: _container } = render(
      <HtmlBlockSection alignment="none" />
    );
    void _container;
    expect(screen.getByText('No HTML content added yet')).toBeDefined();
  });

  it('renders title when provided (line 36)', () => {
    render(
      <HtmlBlockSection title="My Block" htmlContent="<p>Hi</p>" alignment="none" />
    );
    expect(screen.getByText('My Block')).toBeDefined();
  });

  it('renders with alignment "left" (line 51)', () => {
    const { container } = render(
      <HtmlBlockSection alignment="left" htmlContent="<p>Left</p>" />
    );
    expect(container.querySelector('.justify-start')).toBeTruthy();
  });

  it('renders with alignment "right" (line 51)', () => {
    const { container } = render(
      <HtmlBlockSection alignment="right" htmlContent="<p>Right</p>" />
    );
    expect(container.querySelector('.justify-end')).toBeTruthy();
  });

  it('renders with alignment "center" (line 53 - default)', () => {
    const { container } = render(
      <HtmlBlockSection alignment="center" htmlContent="<p>Center</p>" />
    );
    expect(container.querySelector('.justify-center')).toBeTruthy();
  });

  it('renders title in flex wrapper mode', () => {
    render(
      <HtmlBlockSection title="Block Title" alignment="center" htmlContent="<p>Content</p>" />
    );
    expect(screen.getByText('Block Title')).toBeDefined();
  });

  it('shows empty state in flex wrapper mode when no content', () => {
    render(
      <HtmlBlockSection alignment="center" htmlContent="" />
    );
    expect(screen.getByText('No HTML content added yet')).toBeDefined();
  });

  it('sanitizes dangerous HTML (XSS prevention)', () => {
    const { container } = render(
      <HtmlBlockSection htmlContent='<script>alert("xss")</script><p>Safe</p>' />
    );
    const contentDiv = container.querySelector('.html-block-content');
    expect(contentDiv?.innerHTML).not.toContain('script');
    expect(contentDiv?.innerHTML).toContain('<p>Safe</p>');
  });
});
