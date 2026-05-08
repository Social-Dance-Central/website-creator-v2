import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SDCLoader } from '../sdc-loader';

describe('SDCLoader', () => {
  it('renders with default props (lg size, no text)', () => {
    const { container } = render(<SDCLoader />);
    const img = container.querySelector('img');
    expect(img).toBeDefined();
    expect(img?.className).toContain('h-16 w-16');
    expect(screen.queryByText('Loading...')).toBeNull();
  });

  it('renders with showText=true displaying the loading text', () => {
    render(<SDCLoader showText={true} />);
    expect(screen.getByText('Loading...')).toBeDefined();
  });

  it('renders with custom text when showText is true', () => {
    render(<SDCLoader showText={true} text="Please wait" />);
    expect(screen.getByText('Please wait')).toBeDefined();
  });

  it('renders sm size with smaller classes', () => {
    const { container } = render(<SDCLoader size="sm" />);
    const img = container.querySelector('img');
    expect(img?.className).toContain('h-8 w-8');
  });
});
