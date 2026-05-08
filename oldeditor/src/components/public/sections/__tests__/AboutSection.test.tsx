import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AboutSection } from '../AboutSection';

describe('AboutSection', () => {
  it('renders HTML content', () => {
    render(<AboutSection content="<p>Hello world</p>" />);
    expect(screen.getByText('Hello world')).toBeDefined();
  });

  it('renders bold text from HTML', () => {
    render(<AboutSection content="<strong>Important</strong>" />);
    expect(screen.getByText('Important')).toBeDefined();
  });

  it('shows fallback when content is undefined', () => {
    render(<AboutSection />);
    expect(screen.getByText('No content available')).toBeDefined();
  });

  it('shows fallback when content is empty string', () => {
    render(<AboutSection content="" />);
    expect(screen.getByText('No content available')).toBeDefined();
  });
});
