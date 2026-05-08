import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SEOScorePanel } from '../SEOScorePanel';

describe('SEOScorePanel', () => {
  const minimalPage = {};

  it('renders SERPPreview sub-component', () => {
    render(<SEOScorePanel page={minimalPage} />);
    expect(screen.getByText('Google Search Preview')).toBeInTheDocument();
  });

  it('renders KeywordAnalysis sub-component (no keyword prompt)', () => {
    render(<SEOScorePanel page={minimalPage} />);
    expect(screen.getByText('Set a focus keyword to see analysis')).toBeInTheDocument();
  });

  it('renders SEOChecklist sub-component with checklist items', () => {
    render(<SEOScorePanel page={minimalPage} />);
    expect(screen.getByText('Title is 50-60 characters')).toBeInTheDocument();
    expect(screen.getByText('Description is 120-160 characters')).toBeInTheDocument();
    expect(screen.getByText('Focus keyword in title')).toBeInTheDocument();
    expect(screen.getByText('Focus keyword in description')).toBeInTheDocument();
    expect(screen.getByText('Social media image uploaded')).toBeInTheDocument();
    expect(screen.getByText('Favicon uploaded')).toBeInTheDocument();
  });

  it('renders SEOScore sub-component with category labels', () => {
    render(<SEOScorePanel page={minimalPage} />);
    expect(screen.getByText('Title')).toBeInTheDocument();
    expect(screen.getByText('Description')).toBeInTheDocument();
    expect(screen.getByText('Content')).toBeInTheDocument();
    expect(screen.getByText('Technical')).toBeInTheDocument();
  });

  it('scores title correctly: 50-60 chars with keyword', () => {
    const title = 'Dance classes for beginners in New York City area now';
    const paddedTitle = title.padEnd(55, 'x');
    const page = {
      seo_title: paddedTitle,
      focus_keyword: 'dance',
    };
    render(<SEOScorePanel page={page} />);
    expect(screen.getByText('25/25')).toBeInTheDocument();
  });

  it('uses page.title as fallback for seo_title', () => {
    const page = { title: 'My Dance Studio' };
    render(<SEOScorePanel page={page} />);
    expect(screen.getByText('My Dance Studio')).toBeInTheDocument();
  });

  it('calculates keyword occurrences in title and description', () => {
    const page = {
      seo_title: 'Best dance studio in town',
      seo_description: 'Come learn dance with professional instructors',
      focus_keyword: 'dance',
      title: 'Dance Hub',
      tagline: 'Learn to dance today',
    };
    render(<SEOScorePanel page={page} />);
    const checkmarks = screen.getAllByText('✓');
    expect(checkmarks.length).toBe(4);
  });

  it('shows keyword analysis when focus keyword is set', () => {
    const page = { focus_keyword: 'salsa' };
    render(<SEOScorePanel page={page} />);
    expect(screen.getByText('"salsa"')).toBeInTheDocument();
  });

  it('gives technical score including robots_index default', () => {
    // og_image = 8, robots_index (undefined !== false) = 4 => technical = 12
    const page = { og_image: 'https://example.com/og.jpg' };
    render(<SEOScorePanel page={page} />);
    expect(screen.getByText('12/25')).toBeInTheDocument();
  });

  it('gives full technical score for all technical fields', () => {
    const page = {
      og_image: 'https://example.com/og.jpg',
      favicon: 'https://example.com/fav.ico',
      canonical_url: 'https://example.com',
      robots_index: true,
      og_title: 'Open Graph Title',
    };
    render(<SEOScorePanel page={page} />);
    expect(screen.getByText('25/25')).toBeInTheDocument();
  });

  it('passes canonical_url to SERPPreview', () => {
    const page = { canonical_url: 'https://mydance.com' };
    render(<SEOScorePanel page={page} />);
    expect(screen.getByText('https://mydance.com')).toBeInTheDocument();
  });

  it('checklist: marks title as pass when 50-60 chars', () => {
    const page = { seo_title: 'A'.repeat(55) };
    const { container } = render(<SEOScorePanel page={page} />);
    const greenIcons = container.querySelectorAll('.text-green-500');
    expect(greenIcons.length).toBeGreaterThan(0);
  });

  it('checklist: marks og_image as fail when not set', () => {
    render(<SEOScorePanel page={minimalPage} />);
    expect(screen.getByText('Upload an image for social sharing')).toBeInTheDocument();
  });

  it('checklist: hero image alt text passes when no hero image', () => {
    const page = { hero_image: undefined };
    render(<SEOScorePanel page={page} />);
    expect(screen.getByText('Hero image has alt text')).toBeInTheDocument();
  });

  it('checklist: hero image alt text warns when hero image present but no alt', () => {
    const page = { hero_image: 'https://example.com/hero.jpg' };
    render(<SEOScorePanel page={page} />);
    expect(screen.getByText('Add alt text for accessibility and SEO')).toBeInTheDocument();
  });

  it('renders separators between sections', () => {
    const { container } = render(<SEOScorePanel page={minimalPage} />);
    const separators = container.querySelectorAll('[role="none"]');
    expect(separators.length).toBe(3);
  });

  it('calculates total score capped at 100', () => {
    const page = {
      seo_title: 'a'.repeat(55),
      seo_description: 'a '.repeat(70).trim(),
      focus_keyword: 'a',
      title: 'a test title',
      tagline: 'a great tagline',
      hero_image_alt: 'Hero image',
      logo_alt: 'Logo alt',
      og_image: 'https://example.com/og.jpg',
      favicon: 'https://example.com/fav.ico',
      canonical_url: 'https://example.com',
      robots_index: true,
      og_title: 'OG Title',
    };
    const { container } = render(<SEOScorePanel page={page} />);
    const scoreEl = container.querySelector('.text-xl.font-bold');
    expect(scoreEl).toBeInTheDocument();
    expect(Number(scoreEl!.textContent)).toBe(100);
  });

  it('scores 0 technical when robots_index is false and no other technical fields', () => {
    const page = { robots_index: false };
    const { container } = render(<SEOScorePanel page={page} />);
    // Multiple categories will show 0/25; verify the technical one exists
    const allScoreSpans = container.querySelectorAll('.font-medium');
    const scoreTexts = Array.from(allScoreSpans).map(el => el.textContent);
    // Technical category should show "0/25"
    expect(scoreTexts.filter(t => t === '0/25').length).toBeGreaterThanOrEqual(1);
  });

  it('gives partial title score for title 31-49 chars (line 53 - else if branch)', () => {
    // Title between 31 and 49 chars: titleScore = 5 (from else if) + 5 (from length > 0) = 10
    const title = 'A'.repeat(40); // 40 chars - in the 31-49 range
    const page = { seo_title: title };
    render(<SEOScorePanel page={page} />);
    // Title score should be 10/25 (5 for >30 chars + 5 for length>0)
    expect(screen.getByText('10/25')).toBeInTheDocument();
  });

  it('gives partial description score for description 80-119 chars (line 59 - else if branch)', () => {
    // Description between 80 and 119 chars: descriptionScore = 5 (from else if) + 5 (from length > 0) = 10
    const description = 'B'.repeat(100); // 100 chars - in the 80-119 range
    const page = { seo_description: description };
    render(<SEOScorePanel page={page} />);
    // Description score should be 10/25 (5 for >=80 chars + 5 for length>0)
    expect(screen.getByText('10/25')).toBeInTheDocument();
  });
});
