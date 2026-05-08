import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LocationSection } from '../LocationSection';

describe('LocationSection', () => {
  it('renders venue name', () => {
    render(<LocationSection venueName="Dance Hall" />);
    expect(screen.getByText('Dance Hall')).toBeDefined();
  });

  it('renders address', () => {
    render(<LocationSection address="123 Main Street" />);
    expect(screen.getByText(/123 Main Street/)).toBeDefined();
  });

  it('renders city and country', () => {
    render(<LocationSection city="New York" country="USA" />);
    expect(screen.getByText(/New York/)).toBeDefined();
  });

  it('renders all location fields together', () => {
    render(
      <LocationSection
        venueName="Studio X"
        address="456 Dance Ave"
        city="London"
        country="UK"
      />
    );
    expect(screen.getByText('Studio X')).toBeDefined();
    expect(screen.getByText(/456 Dance Ave/)).toBeDefined();
  });

  it('renders without venue name', () => {
    render(<LocationSection address="123 St" city="NYC" />);
    expect(screen.getByText(/123 St/)).toBeDefined();
  });
});
