import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { KeywordAnalysis } from '../KeywordAnalysis';

const defaultOccurrences = {
  title: false,
  description: false,
  heroTitle: false,
  tagline: false,
};

describe('KeywordAnalysis', () => {
  it('shows "Set a focus keyword" prompt when no keyword', () => {
    render(
      <KeywordAnalysis keyword="" occurrences={defaultOccurrences} density={0} />
    );
    expect(screen.getByText('Set a focus keyword to see analysis')).toBeInTheDocument();
  });

  it('displays keyword in quotes when provided', () => {
    render(
      <KeywordAnalysis keyword="salsa" occurrences={defaultOccurrences} density={1.5} />
    );
    expect(screen.getByText('"salsa"')).toBeInTheDocument();
  });

  it('displays density percentage', () => {
    render(
      <KeywordAnalysis keyword="dance" occurrences={defaultOccurrences} density={2.3} />
    );
    expect(screen.getByText('2.3% (Optimal)')).toBeInTheDocument();
  });

  it('shows "Low" status for density < 0.5', () => {
    render(
      <KeywordAnalysis keyword="dance" occurrences={defaultOccurrences} density={0.2} />
    );
    expect(screen.getByText('0.2% (Low)')).toBeInTheDocument();
  });

  it('shows "Optimal" status for density between 0.5 and 3', () => {
    render(
      <KeywordAnalysis keyword="dance" occurrences={defaultOccurrences} density={1.5} />
    );
    expect(screen.getByText('1.5% (Optimal)')).toBeInTheDocument();
  });

  it('shows "High" status for density > 3', () => {
    render(
      <KeywordAnalysis keyword="dance" occurrences={defaultOccurrences} density={4.2} />
    );
    expect(screen.getByText('4.2% (High)')).toBeInTheDocument();
  });

  it('applies yellow color for low density', () => {
    const { container } = render(
      <KeywordAnalysis keyword="dance" occurrences={defaultOccurrences} density={0.3} />
    );
    const statusEl = container.querySelector('.text-yellow-600');
    expect(statusEl).toBeInTheDocument();
  });

  it('applies green color for optimal density', () => {
    const { container } = render(
      <KeywordAnalysis keyword="dance" occurrences={defaultOccurrences} density={1.0} />
    );
    const statusEl = container.querySelector('.text-green-600');
    expect(statusEl).toBeInTheDocument();
  });

  it('applies red color for high density', () => {
    const { container } = render(
      <KeywordAnalysis keyword="dance" occurrences={defaultOccurrences} density={3.5} />
    );
    const statusEl = container.querySelector('.text-red-500');
    expect(statusEl).toBeInTheDocument();
  });

  it('renders all 4 location labels', () => {
    render(
      <KeywordAnalysis keyword="dance" occurrences={defaultOccurrences} density={1.0} />
    );
    expect(screen.getByText('Keyword in Title')).toBeInTheDocument();
    expect(screen.getByText('Keyword in Description')).toBeInTheDocument();
    expect(screen.getByText('Keyword in Hero')).toBeInTheDocument();
    expect(screen.getByText('Keyword in Tagline')).toBeInTheDocument();
  });

  it('shows checkmark for found occurrences', () => {
    const occurrences = {
      title: true,
      description: false,
      heroTitle: true,
      tagline: false,
    };
    render(
      <KeywordAnalysis keyword="dance" occurrences={occurrences} density={1.5} />
    );
    const checkmarks = screen.getAllByText('✓');
    expect(checkmarks.length).toBe(2);
  });

  it('shows circle for missing occurrences', () => {
    render(
      <KeywordAnalysis keyword="dance" occurrences={defaultOccurrences} density={1.0} />
    );
    const circles = screen.getAllByText('○');
    expect(circles.length).toBe(4);
  });

  it('applies green background for found locations', () => {
    const occurrences = {
      title: true,
      description: false,
      heroTitle: false,
      tagline: false,
    };
    const { container } = render(
      <KeywordAnalysis keyword="dance" occurrences={occurrences} density={1.0} />
    );
    const greenBadge = container.querySelector('.bg-green-500\\/10');
    expect(greenBadge).toBeInTheDocument();
  });

  it('applies muted background for missing locations', () => {
    const { container } = render(
      <KeywordAnalysis keyword="dance" occurrences={defaultOccurrences} density={1.0} />
    );
    const mutedBadges = container.querySelectorAll('.bg-muted\\/50');
    expect(mutedBadges.length).toBe(4);
  });

  it('formats density to one decimal place', () => {
    render(
      <KeywordAnalysis keyword="dance" occurrences={defaultOccurrences} density={1.567} />
    );
    expect(screen.getByText('1.6% (Optimal)')).toBeInTheDocument();
  });

  it('shows density at boundary value 0.5 as Optimal', () => {
    render(
      <KeywordAnalysis keyword="dance" occurrences={defaultOccurrences} density={0.5} />
    );
    expect(screen.getByText('0.5% (Optimal)')).toBeInTheDocument();
  });

  it('shows density at boundary value 3.0 as Optimal', () => {
    render(
      <KeywordAnalysis keyword="dance" occurrences={defaultOccurrences} density={3.0} />
    );
    expect(screen.getByText('3.0% (Optimal)')).toBeInTheDocument();
  });
});
