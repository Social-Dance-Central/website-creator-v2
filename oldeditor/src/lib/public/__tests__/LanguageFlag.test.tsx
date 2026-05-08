import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LanguageFlag } from '../LanguageFlag';
import { getLanguageByCode } from '../languages';

describe('LanguageFlag', () => {
  it('renders globe emoji when language is undefined', () => {
    const { container } = render(<LanguageFlag language={undefined} />);
    expect(container.textContent).toBe('🌐');
  });

  it('renders emoji flag for a standard language (Spanish)', () => {
    const es = getLanguageByCode('es')!;
    const { container } = render(<LanguageFlag language={es} />);
    expect(container.querySelector('span')).toBeDefined();
    expect(container.textContent).toBe(es.flag);
  });

  it('renders Catalan flag as an <img> using its flagImage', () => {
    const ca = getLanguageByCode('ca')!;
    render(<LanguageFlag language={ca} />);

    const img = screen.getByRole('img');
    expect(img).toBeDefined();
    expect(img.getAttribute('alt')).toBe('Catalan flag');
    expect(img.getAttribute('src')).toBe('/branding/flag-ca.png');
  });

  it('applies className to Catalan flag img', () => {
    const ca = getLanguageByCode('ca')!;
    render(<LanguageFlag language={ca} className="my-flag" />);

    const img = screen.getByRole('img');
    expect(img.className).toContain('my-flag');
  });

  it('applies className to emoji flag span', () => {
    const en = getLanguageByCode('en')!;
    const { container } = render(<LanguageFlag language={en} className="my-flag" />);
    const span = container.querySelector('span');
    expect(span!.className).toContain('my-flag');
  });
});
