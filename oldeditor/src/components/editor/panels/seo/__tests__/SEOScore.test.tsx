import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SEOScore } from '../SEOScore';

const defaultBreakdown = { title: 20, description: 15, content: 10, technical: 5 };

describe('SEOScore', () => {
  it('displays the overall score number', () => {
    render(<SEOScore score={75} breakdown={defaultBreakdown} />);
    expect(screen.getByText('75')).toBeInTheDocument();
  });

  it('renders all 4 category labels', () => {
    render(<SEOScore score={50} breakdown={defaultBreakdown} />);
    expect(screen.getByText('Title')).toBeInTheDocument();
    expect(screen.getByText('Description')).toBeInTheDocument();
    expect(screen.getByText('Content')).toBeInTheDocument();
    expect(screen.getByText('Technical')).toBeInTheDocument();
  });

  it('renders category scores with max values', () => {
    render(<SEOScore score={50} breakdown={defaultBreakdown} />);
    expect(screen.getByText('20/25')).toBeInTheDocument();
    expect(screen.getByText('15/25')).toBeInTheDocument();
    expect(screen.getByText('10/25')).toBeInTheDocument();
    expect(screen.getByText('5/25')).toBeInTheDocument();
  });

  it('applies green color for score >= 80', () => {
    render(<SEOScore score={85} breakdown={defaultBreakdown} />);
    const scoreEl = screen.getByText('85');
    expect(scoreEl.className).toContain('text-green-600');
  });

  it('applies yellow color for score >= 60 and < 80', () => {
    render(<SEOScore score={65} breakdown={defaultBreakdown} />);
    const scoreEl = screen.getByText('65');
    expect(scoreEl.className).toContain('text-yellow-600');
  });

  it('applies orange color for score >= 40 and < 60', () => {
    render(<SEOScore score={45} breakdown={defaultBreakdown} />);
    const scoreEl = screen.getByText('45');
    expect(scoreEl.className).toContain('text-orange-500');
  });

  it('applies red color for score < 40', () => {
    render(<SEOScore score={20} breakdown={defaultBreakdown} />);
    const scoreEl = screen.getByText('20');
    expect(scoreEl.className).toContain('text-red-500');
  });

  it('renders SVG circle for score visualization', () => {
    const { container } = render(<SEOScore score={50} breakdown={defaultBreakdown} />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    const circles = container.querySelectorAll('circle');
    expect(circles.length).toBe(2); // background + progress
  });

  it('renders 4 progress bars for categories', () => {
    const { container } = render(<SEOScore score={50} breakdown={defaultBreakdown} />);
    // 4 category bars, each has an outer and inner div
    const progressBars = container.querySelectorAll('.h-1\\.5');
    expect(progressBars.length).toBe(4);
  });

  it('applies green progress bar color for category score >= 80%', () => {
    const breakdown = { title: 22, description: 5, content: 5, technical: 5 };
    const { container } = render(<SEOScore score={37} breakdown={breakdown} />);
    // title is 22/25 = 88% → green
    const greenBars = container.querySelectorAll('.bg-green-500');
    expect(greenBars.length).toBeGreaterThan(0);
  });

  it('applies red progress bar color for category score < 40%', () => {
    const breakdown = { title: 2, description: 2, content: 2, technical: 2 };
    const { container } = render(<SEOScore score={8} breakdown={breakdown} />);
    // All categories are 2/25 = 8% → red
    const redBars = container.querySelectorAll('.bg-red-500');
    expect(redBars.length).toBe(4);
  });

  it('displays score 0 correctly', () => {
    const zeroBreakdown = { title: 0, description: 0, content: 0, technical: 0 };
    render(<SEOScore score={0} breakdown={zeroBreakdown} />);
    expect(screen.getByText('0')).toBeInTheDocument();
    expect(screen.getAllByText('0/25').length).toBe(4);
  });

  it('displays score 100 correctly', () => {
    const fullBreakdown = { title: 25, description: 25, content: 25, technical: 25 };
    render(<SEOScore score={100} breakdown={fullBreakdown} />);
    expect(screen.getByText('100')).toBeInTheDocument();
    expect(screen.getAllByText('25/25').length).toBe(4);
  });
});
