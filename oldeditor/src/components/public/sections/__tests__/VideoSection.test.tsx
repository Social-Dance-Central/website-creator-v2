import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { VideoSection } from '../VideoSection';

describe('VideoSection', () => {
  it('shows empty state when no video', () => {
    render(<VideoSection />);
    expect(screen.getByText('No video added yet')).toBeDefined();
  });

  it('shows empty state for empty URL', () => {
    render(<VideoSection videoUrl="" />);
    expect(screen.getByText('No video added yet')).toBeDefined();
  });

  it('renders YouTube embed', () => {
    const { container } = render(
      <VideoSection videoType="youtube" videoUrl="https://www.youtube.com/watch?v=dQw4w9WgXcQ" />
    );
    const iframe = container.querySelector('iframe');
    expect(iframe).toBeTruthy();
    expect(iframe?.getAttribute('src')).toContain('youtube.com/embed');
  });

  it('renders video element for upload type', () => {
    const { container } = render(
      <VideoSection videoType="upload" videoUrl="/video.mp4" />
    );
    const video = container.querySelector('video');
    expect(video).toBeTruthy();
  });

  it('renders caption when provided', () => {
    render(
      <VideoSection videoType="upload" videoUrl="/video.mp4" caption="My video caption" />
    );
    expect(screen.getByText('My video caption')).toBeDefined();
  });

  it('returns null embed for non-matching YouTube URL (line 18)', () => {
    render(
      <VideoSection videoType="youtube" videoUrl="https://notyoutube.com/watch" />
    );
    expect(screen.getByText('Invalid video URL')).toBeDefined();
  });

  it('renders Vimeo embed (lines 22-24)', () => {
    const { container } = render(
      <VideoSection videoType="vimeo" videoUrl="https://vimeo.com/123456789" />
    );
    const iframe = container.querySelector('iframe');
    expect(iframe).toBeTruthy();
    expect(iframe?.getAttribute('src')).toContain('player.vimeo.com/video/123456789');
  });

  it('returns null embed for non-matching Vimeo URL (line 26)', () => {
    render(
      <VideoSection videoType="vimeo" videoUrl="https://notvimeo.com/abc" />
    );
    expect(screen.getByText('Invalid video URL')).toBeDefined();
  });

  it('shows invalid URL for YouTube with bad URL (lines 52-53)', () => {
    render(
      <VideoSection videoType="youtube" videoUrl="https://youtube.com/no-match-here" />
    );
    expect(screen.getByText('Invalid video URL')).toBeDefined();
  });

  it('shows invalid URL for unknown video type (line 57)', () => {
    render(
      <VideoSection videoType="dailymotion" videoUrl="https://dailymotion.com/video/123" />
    );
    expect(screen.getByText('Invalid video URL')).toBeDefined();
  });

  it('renders YouTube embed with youtu.be short URL', () => {
    const { container } = render(
      <VideoSection videoType="youtube" videoUrl="https://youtu.be/dQw4w9WgXcQ" />
    );
    const iframe = container.querySelector('iframe');
    expect(iframe).toBeTruthy();
    expect(iframe?.getAttribute('src')).toContain('youtube.com/embed/dQw4w9WgXcQ');
  });

  it('renders YouTube embed with embed URL', () => {
    const { container } = render(
      <VideoSection videoType="youtube" videoUrl="https://youtube.com/embed/dQw4w9WgXcQ" />
    );
    const iframe = container.querySelector('iframe');
    expect(iframe).toBeTruthy();
    expect(iframe?.getAttribute('src')).toContain('youtube.com/embed/dQw4w9WgXcQ');
  });
});
