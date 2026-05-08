import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ImageSection } from '../ImageSection';

describe('ImageSection', () => {
  it('renders image with src and alt text', () => {
    render(<ImageSection image="photo.jpg" altText="A photo" />);
    const img = screen.getByRole('img');
    expect(img.getAttribute('src')).toBe('photo.jpg');
    expect(img.getAttribute('alt')).toBe('A photo');
  });

  it('renders caption when provided', () => {
    render(<ImageSection image="photo.jpg" caption="My caption" />);
    expect(screen.getByText('My caption')).toBeDefined();
  });

  it('does not render caption when not provided', () => {
    render(<ImageSection image="photo.jpg" />);
    expect(screen.queryByText('figcaption')).toBeNull();
  });

  it('shows "No image selected" when no image provided', () => {
    render(<ImageSection />);
    expect(screen.getByText('No image selected')).toBeDefined();
  });

  it('shows "No image selected" for empty image string', () => {
    render(<ImageSection image="" />);
    expect(screen.getByText('No image selected')).toBeDefined();
  });

  it('uses lazy loading on image', () => {
    render(<ImageSection image="photo.jpg" />);
    const img = screen.getByRole('img');
    expect(img.getAttribute('loading')).toBe('lazy');
  });
});
