import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

// Mock child editors to avoid rendering their full complexity
vi.mock('../ThemesEditor', () => ({ ThemesEditor: () => <div data-testid="themes-editor" /> }));
vi.mock('../DesignEditor', () => ({ DesignEditor: () => <div data-testid="design-editor" /> }));
vi.mock('../AnimationEditor', () => ({ AnimationEditor: () => <div data-testid="animation-editor" /> }));
vi.mock('../EffectsEditor', () => ({ EffectsEditor: () => <div data-testid="effects-editor" /> }));
vi.mock('../TypographyEditor', () => ({ TypographyEditor: () => <div data-testid="typography-editor" /> }));

import { DesignPanel } from '../DesignPanel';

const defaultPage = {
  id: 'p1',
  owner_id: 'u1',
  title: 'Test Page',
} as any;

describe('DesignPanel', () => {
  it('renders all accordion sections', () => {
    render(<DesignPanel page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByText('Themes')).toBeInTheDocument();
    expect(screen.getByText('Colors')).toBeInTheDocument();
    expect(screen.getByText('Animations')).toBeInTheDocument();
    expect(screen.getByText('Effects')).toBeInTheDocument();
    expect(screen.getByText('Typography')).toBeInTheDocument();
  });

  it('renders sub-editors inside accordion', () => {
    render(<DesignPanel page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByTestId('themes-editor')).toBeInTheDocument();
    expect(screen.getByTestId('design-editor')).toBeInTheDocument();
  });
});
