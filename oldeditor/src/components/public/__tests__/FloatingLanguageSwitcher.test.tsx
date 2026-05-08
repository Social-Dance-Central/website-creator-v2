import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('@/lib/public/colorUtils', () => ({
  toCSS: (color: string) => color,
}));

vi.mock('@/lib/public/languages', () => ({
  getLanguageByCode: (code: string) => {
    const langs: Record<string, any> = {
      en: { code: 'en', name: 'English', nativeName: 'English', flag: '🇬🇧' },
      es: { code: 'es', name: 'Spanish', nativeName: 'Español', flag: '🇪🇸' },
      fr: { code: 'fr', name: 'French', nativeName: 'Français', flag: '🇫🇷' },
    };
    return langs[code] || null;
  },
}));

import { FloatingLanguageSwitcher } from '../FloatingLanguageSwitcher';

describe('FloatingLanguageSwitcher', () => {
  const defaultProps = {
    currentLanguage: 'en',
    enabledLanguages: ['en', 'es', 'fr'],
    onLanguageChange: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // 1. renders nothing when only one language enabled
  it('renders nothing when only one language enabled', () => {
    const { container } = render(
      <FloatingLanguageSwitcher
        {...defaultProps}
        enabledLanguages={['en']}
      />
    );
    expect(container.innerHTML).toBe('');
  });

  // 2. renders floating button with current language flag
  it('renders floating button with current language flag', () => {
    render(<FloatingLanguageSwitcher {...defaultProps} />);
    const button = screen.getByRole('button', { name: 'Change language' });
    expect(button).toBeInTheDocument();
    expect(button.textContent).toContain('🇬🇧');
  });

  // 3. shows language name in dropdown style
  it('shows language name in dropdown style', () => {
    render(<FloatingLanguageSwitcher {...defaultProps} displayStyle="dropdown" />);
    const button = screen.getByRole('button', { name: 'Change language' });
    expect(button.textContent).toContain('EN');
  });

  // 4. shows only flag in flags-only style
  it('shows only flag in flags-only style', () => {
    render(<FloatingLanguageSwitcher {...defaultProps} displayStyle="flags-only" />);
    const button = screen.getByRole('button', { name: 'Change language' });
    expect(button.textContent).toContain('🇬🇧');
    // In flags-only mode, the language code text span should not be rendered
    expect(button.textContent).not.toContain('EN');
  });

  // 5. shows native name in full-names style
  it('shows native name in full-names style', () => {
    render(<FloatingLanguageSwitcher {...defaultProps} displayStyle="full-names" />);
    const button = screen.getByRole('button', { name: 'Change language' });
    expect(button.textContent).toContain('English');
  });

  // 6. opens panel on button click
  it('opens panel on button click', () => {
    render(<FloatingLanguageSwitcher {...defaultProps} />);
    const button = screen.getByRole('button', { name: 'Change language' });
    expect(button).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(button);

    expect(button).toHaveAttribute('aria-expanded', 'true');
    // Panel should now show language options
    expect(screen.getByText('Language')).toBeInTheDocument();
  });

  // 7. closes panel on language selection
  it('closes panel on language selection', () => {
    render(<FloatingLanguageSwitcher {...defaultProps} />);
    const toggleButton = screen.getByRole('button', { name: 'Change language' });

    // Open panel
    fireEvent.click(toggleButton);
    expect(toggleButton).toHaveAttribute('aria-expanded', 'true');

    // Click on Spanish option
    const allButtons = screen.getAllByRole('button');
    const spanishButton = allButtons.find(btn => btn.textContent?.includes('🇪🇸'));
    fireEvent.click(spanishButton!);

    // Panel should close
    expect(toggleButton).toHaveAttribute('aria-expanded', 'false');
  });

  // 8. calls onLanguageChange when language selected
  it('calls onLanguageChange when language selected', () => {
    const onLanguageChange = vi.fn();
    render(
      <FloatingLanguageSwitcher
        {...defaultProps}
        onLanguageChange={onLanguageChange}
      />
    );

    // Open panel
    fireEvent.click(screen.getByRole('button', { name: 'Change language' }));

    // Click on French option
    const allButtons = screen.getAllByRole('button');
    const frenchButton = allButtons.find(btn => btn.textContent?.includes('🇫🇷'));
    fireEvent.click(frenchButton!);

    expect(onLanguageChange).toHaveBeenCalledWith('fr');
  });

  // 9. closes panel on Escape key
  it('closes panel on Escape key', () => {
    render(<FloatingLanguageSwitcher {...defaultProps} />);
    const button = screen.getByRole('button', { name: 'Change language' });

    // Open panel
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');

    // Press Escape
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  // 10. has correct aria attributes
  it('has correct aria attributes', () => {
    render(<FloatingLanguageSwitcher {...defaultProps} />);
    const button = screen.getByRole('button', { name: 'Change language' });
    expect(button).toHaveAttribute('aria-label', 'Change language');
    expect(button).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
  });

  // 11. closes panel when clicking outside
  it('closes panel when clicking outside', () => {
    render(<FloatingLanguageSwitcher {...defaultProps} />);
    const button = screen.getByRole('button', { name: 'Change language' });

    // Open panel
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');

    // Click outside the container
    fireEvent.mouseDown(document.body);

    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  // 12. closes panel when X button is clicked
  it('closes panel when X button is clicked', () => {
    render(<FloatingLanguageSwitcher {...defaultProps} />);
    const toggleButton = screen.getByRole('button', { name: 'Change language' });

    // Open panel
    fireEvent.click(toggleButton);
    expect(toggleButton).toHaveAttribute('aria-expanded', 'true');

    // Find and click the X (close) button inside the panel
    const allButtons = screen.getAllByRole('button');
    // The X button is the one that's not the toggle and not a language option
    // It contains the X icon and is inside the panel header
    const xButton = allButtons.find(btn => {
      const svg = btn.querySelector('svg');
      return svg && btn !== toggleButton && btn.closest('.absolute.bottom-full');
    });
    expect(xButton).toBeDefined();
    fireEvent.click(xButton!);

    expect(toggleButton).toHaveAttribute('aria-expanded', 'false');
  });

  // 13. shows native names for language options in full-names display style
  it('shows native names in panel when displayStyle is full-names', () => {
    render(<FloatingLanguageSwitcher {...defaultProps} displayStyle="full-names" />);
    const button = screen.getByRole('button', { name: 'Change language' });

    fireEvent.click(button);

    // Panel should show native names
    expect(screen.getByText('Español')).toBeInTheDocument();
    expect(screen.getByText('Français')).toBeInTheDocument();
  });

  // 14. unknown language code triggers all fallbacks on the floating button
  it('shows fallback globe and uppercase code for unknown currentLanguage', () => {
    render(
      <FloatingLanguageSwitcher
        {...defaultProps}
        currentLanguage="zz"
        enabledLanguages={['en', 'zz']}
        displayStyle="dropdown"
      />
    );
    const button = screen.getByRole('button', { name: 'Change language' });
    // currentLang is null for 'zz', so flag falls back to globe (line 133)
    expect(button.textContent).toContain('🌐');
    // code.toUpperCase() falls back to currentLanguage.toUpperCase() (line 138)
    expect(button.textContent).toContain('ZZ');
  });

  // 15. unknown language in panel list triggers flag and code fallbacks
  it('shows fallback globe and langCode in panel for unknown language', () => {
    render(
      <FloatingLanguageSwitcher
        {...defaultProps}
        enabledLanguages={['en', 'zz']}
        displayStyle="dropdown"
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Change language' }));

    // In the expanded panel, unknown lang 'zz' should show:
    // - globe fallback for flag (line 104)
    // - langCode 'zz' as text since lang?.code is null (line 106)
    const allButtons = screen.getAllByRole('button');
    const unknownLangButton = allButtons.find(btn => btn.textContent?.includes('zz'));
    expect(unknownLangButton).toBeDefined();
    expect(unknownLangButton?.textContent).toContain('🌐');
  });

  // 16. unknown currentLanguage with full-names style
  it('shows fallback on button for unknown language in full-names style', () => {
    render(
      <FloatingLanguageSwitcher
        {...defaultProps}
        currentLanguage="zz"
        enabledLanguages={['en', 'zz']}
        displayStyle="full-names"
      />
    );
    const button = screen.getByRole('button', { name: 'Change language' });
    // full-names style shows nativeName which is undefined for unknown, rendered as empty
    expect(button.textContent).toContain('🌐');
  });
});
