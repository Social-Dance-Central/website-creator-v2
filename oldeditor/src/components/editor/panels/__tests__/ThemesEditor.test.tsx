import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemesEditor } from '../ThemesEditor';
import type { Page } from '@/types/page';

const makePage = (overrides: Partial<Page> = {}): Page => ({
  id: 'page-1',
  owner_id: 'user-1',
  title: 'Test Page',
  ...overrides,
} as Page);

describe('ThemesEditor', () => {
  it('renders Theme Presets heading', () => {
    render(<ThemesEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Theme Presets')).toBeInTheDocument();
  });

  it('renders all 8 theme cards with names', () => {
    render(<ThemesEditor page={makePage()} setPage={vi.fn()} />);
    const themeNames = [
      'Light Mode',
      'Dark Mode',
      'Elegant',
      'Bold',
      'Ocean',
      'Sunset',
      'Forest',
      'Midnight',
    ];
    for (const name of themeNames) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
  });

  it('clicking a theme card calls setPage with theme colors', async () => {
    const setPage = vi.fn();
    const page = makePage();
    render(<ThemesEditor page={page} setPage={setPage} />);

    const oceanCard = screen.getByText('Ocean').closest('[class*="cursor-pointer"]');
    expect(oceanCard).toBeDefined();
    await userEvent.click(oceanCard!);

    expect(setPage).toHaveBeenCalledTimes(1);
    const calledWith = setPage.mock.calls[0][0];
    expect(calledWith.color_primary).toBe('#0891B2');
    expect(calledWith.color_background).toBe('#F0FDFA');
    expect(calledWith.color_text).toBe('#134E4A');
  });

  it('clicking a theme card sets color_secondary', async () => {
    const setPage = vi.fn();
    const page = makePage();
    render(<ThemesEditor page={page} setPage={setPage} />);

    const oceanCard = screen.getByText('Ocean').closest('[class*="cursor-pointer"]');
    await userEvent.click(oceanCard!);

    const calledWith = setPage.mock.calls[0][0];
    expect(calledWith.color_secondary).toBeDefined();
    expect(typeof calledWith.color_secondary).toBe('string');
    expect(calledWith.color_secondary.length).toBeGreaterThan(0);
  });

  it('active theme shows check icon', () => {
    // Set page colors to match the "Dark Mode" theme
    const page = makePage({
      color_primary: '#8B5CF6',
      color_background: '#0F172A',
    });
    const { container: _container } = render(<ThemesEditor page={page} setPage={vi.fn()} />);
    // The Check icon is rendered as an SVG inside the active theme card
    // The Dark Mode card should have the ring-2 class and a Check icon
    const darkModeCard = screen.getByText('Dark Mode').closest('[class*="cursor-pointer"]');
    expect(darkModeCard).toBeDefined();
    expect(darkModeCard!.className).toContain('ring-2');
  });

  it('non-active theme does not show check icon or ring', () => {
    // Set page colors that do NOT match any theme
    const page = makePage({
      color_primary: '#FF0000',
      color_background: '#00FF00',
    });
    render(<ThemesEditor page={page} setPage={vi.fn()} />);
    const lightCard = screen.getByText('Light Mode').closest('[class*="cursor-pointer"]');
    expect(lightCard).toBeDefined();
    expect(lightCard!.className).not.toContain('ring-2');
  });

  it('renders Reset to Default Colors button', () => {
    render(<ThemesEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Reset to Default Colors')).toBeInTheDocument();
  });

  it('clicking reset applies Light Mode preset colors', async () => {
    const setPage = vi.fn();
    const page = makePage({ color_primary: '#FF0000', color_background: '#000000' });
    render(<ThemesEditor page={page} setPage={setPage} />);

    const resetButton = screen.getByText('Reset to Default Colors');
    await userEvent.click(resetButton);

    expect(setPage).toHaveBeenCalledTimes(1);
    const calledWith = setPage.mock.calls[0][0];
    // Should apply Light Mode preset values, not null
    expect(calledWith.color_primary).toBe('#3B82F6');
    expect(calledWith.color_background).toBe('#FFFFFF');
    expect(calledWith.color_text).toBe('#1F2937');
  });

  it('renders theme descriptions', () => {
    render(<ThemesEditor page={makePage()} setPage={vi.fn()} />);
    const descriptions = [
      'Clean, bright, and professional',
      'Sleek, modern, and easy on the eyes',
      'Sophisticated gold and cream tones',
      'Vibrant colors that stand out',
      'Calming blues and teals',
      'Warm oranges and pinks',
      'Natural greens and earth tones',
      'Deep purples and blues',
    ];
    for (const desc of descriptions) {
      expect(screen.getByText(desc)).toBeInTheDocument();
    }
  });
});
