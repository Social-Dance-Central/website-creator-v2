import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LanguageSwitcherAppearance } from '../LanguageSwitcherAppearance';
import type { Page } from '@/types/page';

// Mock LanguageSwitcher component
vi.mock('@/components/public/LanguageSwitcher', () => ({
  LanguageSwitcher: (props: any) => (
    <div data-testid="language-switcher-preview">
      {props.currentLanguage} - {props.displayStyle}
    </div>
  ),
}));

// Mock Radix Select
vi.mock('@/components/ui/select', async () => {
  const React = await import('react');
  return {
    Select: ({ value, onValueChange, children }: any) => (
      <div data-testid="select-root" data-value={value}>
        {React.Children.map(children, (child: any) => {
          if (!child) return null;
          if (child.type?.displayName === 'MockSelectContent') {
            return React.cloneElement(child, { onValueChange, currentValue: value });
          }
          return child;
        })}
      </div>
    ),
    SelectTrigger: Object.assign(
      ({ children, ...props }: any) => <button role="combobox" {...props}>{children}</button>,
      { displayName: 'MockSelectTrigger' }
    ),
    SelectContent: Object.assign(
      ({ children, onValueChange, currentValue }: any) => (
        <div role="listbox">
          {React.Children.map(children, (child: any) => {
            if (!child) return null;
            return React.cloneElement(child, { onValueChange, currentValue });
          })}
        </div>
      ),
      { displayName: 'MockSelectContent' }
    ),
    SelectItem: ({ value, children, onValueChange, currentValue }: any) => (
      <div
        role="option"
        aria-selected={currentValue === value}
        onClick={() => onValueChange?.(value)}
        data-value={value}
      >
        {children}
      </div>
    ),
    SelectValue: ({ placeholder }: any) => <span>{placeholder}</span>,
  };
});

const basePage: Page = {
  id: 'page-1',
  owner_id: 'user-1',
  title: 'Test Site',
  enabled_languages: ['en', 'es'],
  default_language: 'en',
  language_switcher_position: 'navbar',
  language_switcher_style: 'dropdown',
  color_background: '#0F172A',
  color_text: '#FFFFFF',
  sections: [],
} as unknown as Page;

describe('LanguageSwitcherAppearance', () => {
  let setPage: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    setPage = vi.fn();
  });

  it('returns null when only one language (line 69)', () => {
    const singleLangPage = { ...basePage, enabled_languages: ['en'] } as Page;
    const { container } = render(
      <LanguageSwitcherAppearance page={singleLangPage} setPage={setPage} />
    );
    expect(container.innerHTML).toBe('');
  });

  it('renders the collapsible button with title (line 55)', () => {
    render(<LanguageSwitcherAppearance page={basePage} setPage={setPage} />);
    expect(screen.getByText('Language Switcher Appearance')).toBeInTheDocument();
  });

  it('calls setPage with position change (line 62)', async () => {
    render(<LanguageSwitcherAppearance page={basePage} setPage={setPage} />);

    // Expand the collapsible first
    await userEvent.click(screen.getByText('Language Switcher Appearance'));

    // Click the "Floating" position button
    const floatingBtn = screen.getByTitle('Fixed button (bottom-left)');
    await userEvent.click(floatingBtn);

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ language_switcher_position: 'floating' }),
    );
  });

  it('calls setPage with position change to hidden (line 73)', async () => {
    render(<LanguageSwitcherAppearance page={basePage} setPage={setPage} />);
    await userEvent.click(screen.getByText('Language Switcher Appearance'));

    const hiddenBtn = screen.getByTitle("Don't show switcher");
    await userEvent.click(hiddenBtn);

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ language_switcher_position: 'hidden' }),
    );
  });

  it('shows position description text (line 109)', async () => {
    render(<LanguageSwitcherAppearance page={basePage} setPage={setPage} />);
    await userEvent.click(screen.getByText('Language Switcher Appearance'));

    // Default position is navbar - should show its description
    expect(screen.getByText('In the navigation bar')).toBeInTheDocument();
  });

  it('shows style selector when position is not hidden (line 117)', async () => {
    render(<LanguageSwitcherAppearance page={basePage} setPage={setPage} />);
    await userEvent.click(screen.getByText('Language Switcher Appearance'));

    expect(screen.getByText('Display Style')).toBeInTheDocument();
  });

  it('hides style selector when position is hidden (line 91, 93)', async () => {
    const hiddenPage = { ...basePage, language_switcher_position: 'hidden' } as Page;
    render(<LanguageSwitcherAppearance page={hiddenPage} setPage={setPage} />);
    await userEvent.click(screen.getByText('Language Switcher Appearance'));

    expect(screen.queryByText('Display Style')).not.toBeInTheDocument();
  });

  it('shows live preview when position is not hidden (line 123)', async () => {
    render(<LanguageSwitcherAppearance page={basePage} setPage={setPage} />);
    await userEvent.click(screen.getByText('Language Switcher Appearance'));

    expect(screen.getByTestId('language-switcher-preview')).toBeInTheDocument();
    expect(screen.getByText('Preview')).toBeInTheDocument();
  });

  it('hides live preview when position is hidden', async () => {
    const hiddenPage = { ...basePage, language_switcher_position: 'hidden' } as Page;
    render(<LanguageSwitcherAppearance page={hiddenPage} setPage={setPage} />);
    await userEvent.click(screen.getByText('Language Switcher Appearance'));

    expect(screen.queryByTestId('language-switcher-preview')).not.toBeInTheDocument();
  });

  it('changes style via select (line 117)', async () => {
    render(<LanguageSwitcherAppearance page={basePage} setPage={setPage} />);
    await userEvent.click(screen.getByText('Language Switcher Appearance'));

    // Click the "Flags Only" option
    const flagsOption = screen.getByRole('option', { name: /flags only/i });
    flagsOption.click();

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ language_switcher_style: 'flags-only' }),
    );
  });

  it('returns null when enabled_languages is undefined (fallback to ["en"])', () => {
    const noLangsPage = { ...basePage, enabled_languages: undefined } as unknown as Page;
    const { container } = render(
      <LanguageSwitcherAppearance page={noLangsPage} setPage={setPage} />
    );
    // Fallback to ["en"] means only 1 language, so it returns null
    expect(container.innerHTML).toBe('');
  });

  it('shows preview with correct props when position is not hidden', async () => {
    const navbarPage = { ...basePage, language_switcher_position: 'navbar', language_switcher_style: 'flags-only' } as Page;
    render(<LanguageSwitcherAppearance page={navbarPage} setPage={setPage} />);
    await userEvent.click(screen.getByText('Language Switcher Appearance'));

    // Preview should render LanguageSwitcher mock with correct displayStyle
    const preview = screen.getByTestId('language-switcher-preview');
    expect(preview.textContent).toContain('flags-only');
  });
});
