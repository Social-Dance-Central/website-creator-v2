import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SERPPreview } from '../SERPPreview';

describe('SERPPreview', () => {
  it('renders with placeholder title when none provided', () => {
    render(<SERPPreview title="" description="" />);
    expect(screen.getByText('Your Page Title')).toBeInTheDocument();
  });

  it('renders with placeholder description when none provided', () => {
    render(<SERPPreview title="" description="" />);
    expect(
      screen.getByText('Add a meta description to see how your page will appear in search results...')
    ).toBeInTheDocument();
  });

  it('renders provided title and description', () => {
    render(<SERPPreview title="My Dance Studio" description="Learn to dance with us" />);
    expect(screen.getByText('My Dance Studio')).toBeInTheDocument();
    expect(screen.getByText('Learn to dance with us')).toBeInTheDocument();
  });

  it('truncates title longer than 60 characters', () => {
    const longTitle = 'A'.repeat(65);
    render(<SERPPreview title={longTitle} description="" />);
    const truncated = 'A'.repeat(57) + '...';
    expect(screen.getByText(truncated)).toBeInTheDocument();
  });

  it('does not truncate title at exactly 60 characters', () => {
    const exactTitle = 'B'.repeat(60);
    render(<SERPPreview title={exactTitle} description="" />);
    expect(screen.getByText(exactTitle)).toBeInTheDocument();
  });

  it('truncates description longer than 160 characters', () => {
    const longDesc = 'C'.repeat(170);
    render(<SERPPreview title="" description={longDesc} />);
    const truncated = 'C'.repeat(157) + '...';
    expect(screen.getByText(truncated)).toBeInTheDocument();
  });

  it('does not truncate description at exactly 160 characters', () => {
    const exactDesc = 'D'.repeat(160);
    render(<SERPPreview title="" description={exactDesc} />);
    expect(screen.getByText(exactDesc)).toBeInTheDocument();
  });

  it('displays URL when provided', () => {
    render(<SERPPreview title="Test" description="Test" url="https://example.com" />);
    expect(screen.getByText('https://example.com')).toBeInTheDocument();
  });

  it('shows canonical URL prompt when no URL provided', () => {
    render(<SERPPreview title="Test" description="Test" />);
    expect(screen.getByText('Set a canonical URL in SEO settings to preview')).toBeInTheDocument();
  });

  it('shows canonical URL prompt when URL is empty string', () => {
    render(<SERPPreview title="Test" description="Test" url="" />);
    expect(screen.getByText('Set a canonical URL in SEO settings to preview')).toBeInTheDocument();
  });

  it('shows canonical URL prompt when URL is whitespace only', () => {
    render(<SERPPreview title="Test" description="Test" url="   " />);
    expect(screen.getByText('Set a canonical URL in SEO settings to preview')).toBeInTheDocument();
  });

  it('displays character count for title', () => {
    render(<SERPPreview title="Hello World" description="" />);
    expect(screen.getByText('11/60')).toBeInTheDocument();
  });

  it('displays character count for description', () => {
    render(<SERPPreview title="" description="Short desc" />);
    expect(screen.getByText('10/160')).toBeInTheDocument();
  });

  it('shows green color for title length in 50-60 range', () => {
    const goodTitle = 'A'.repeat(55);
    render(<SERPPreview title={goodTitle} description="" />);
    const countEl = screen.getByText('55/60');
    expect(countEl.className).toContain('text-green-600');
  });

  it('shows red color for title length over 60', () => {
    const longTitle = 'A'.repeat(65);
    render(<SERPPreview title={longTitle} description="" />);
    const countEl = screen.getByText('65/60');
    expect(countEl.className).toContain('text-red-500');
  });

  it('shows yellow color for title length under 50', () => {
    const shortTitle = 'A'.repeat(20);
    render(<SERPPreview title={shortTitle} description="" />);
    const countEl = screen.getByText('20/60');
    expect(countEl.className).toContain('text-yellow-600');
  });

  it('shows green color for description length in 120-160 range', () => {
    const goodDesc = 'A'.repeat(140);
    render(<SERPPreview title="" description={goodDesc} />);
    const countEl = screen.getByText('140/160');
    expect(countEl.className).toContain('text-green-600');
  });

  it('shows red color for description length over 160', () => {
    const longDesc = 'A'.repeat(170);
    render(<SERPPreview title="" description={longDesc} />);
    const countEl = screen.getByText('170/160');
    expect(countEl.className).toContain('text-red-500');
  });

  it('shows yellow color for description length under 120', () => {
    const shortDesc = 'A'.repeat(50);
    render(<SERPPreview title="" description={shortDesc} />);
    const countEl = screen.getByText('50/160');
    expect(countEl.className).toContain('text-yellow-600');
  });

  it('renders the "Google Search Preview" label', () => {
    render(<SERPPreview title="" description="" />);
    expect(screen.getByText('Google Search Preview')).toBeInTheDocument();
  });

  it('renders favicon image when both url and favicon provided', () => {
    const { container } = render(
      <SERPPreview title="Test" description="Desc" url="https://example.com" favicon="https://example.com/fav.ico" />
    );
    // Favicon has alt="" so it gets role="presentation" in jsdom; query by tag
    const img = container.querySelector('img');
    expect(img).toBeInTheDocument();
    expect(img?.getAttribute('src')).toBe('https://example.com/fav.ico');
  });

  it('uses placeholder counts when empty title/description', () => {
    render(<SERPPreview title="" description="" />);
    // Placeholder title "Your Page Title" = 15 chars
    expect(screen.getByText('15/60')).toBeInTheDocument();
  });
});
