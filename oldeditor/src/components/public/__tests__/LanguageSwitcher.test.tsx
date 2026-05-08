import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('@/lib/public/languages', () => ({
  getLanguageByCode: vi.fn((code: string) => {
    const langs: Record<string, any> = {
      en: { name: 'English', nativeName: 'English', code: 'en', flag: '🇬🇧' },
      es: { name: 'Spanish', nativeName: 'Español', code: 'es', flag: '🇪🇸' },
      fr: { name: 'French', nativeName: 'Français', code: 'fr', flag: '🇫🇷' },
    };
    return langs[code] || null;
  }),
}));

vi.mock('@/lib/public/colorUtils', () => ({
  toCSS: vi.fn((v: string) => v),
}));

import { LanguageSwitcher } from '../LanguageSwitcher';

describe('LanguageSwitcher', () => {
  const defaultProps = {
    currentLanguage: 'en',
    enabledLanguages: ['en', 'es', 'fr'],
    onLanguageChange: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // 1. returns null when only one language enabled
  it('returns null when only one language enabled', () => {
    const { container } = render(
      <LanguageSwitcher
        {...defaultProps}
        enabledLanguages={['en']}
      />
    );
    expect(container.innerHTML).toBe('');
  });

  // 2. renders flag buttons in flags-only style
  it('renders flag buttons in flags-only style', () => {
    render(
      <LanguageSwitcher
        {...defaultProps}
        displayStyle="flags-only"
      />
    );
    const buttons = screen.getAllByRole('button');
    expect(buttons.length).toBe(3);
    expect(screen.getByLabelText('English')).toBeDefined();
    expect(screen.getByLabelText('Spanish')).toBeDefined();
    expect(screen.getByLabelText('French')).toBeDefined();
  });

  // 3. active flag has scale-110 class in flags-only style
  it('active flag has scale-110 class in flags-only style', () => {
    render(
      <LanguageSwitcher
        {...defaultProps}
        displayStyle="flags-only"
      />
    );
    const englishButton = screen.getByLabelText('English');
    expect(englishButton.className).toContain('scale-110');

    const spanishButton = screen.getByLabelText('Spanish');
    expect(spanishButton.className).not.toContain('scale-110');
  });

  // 4. calls onLanguageChange when flag is clicked
  it('calls onLanguageChange when flag is clicked', () => {
    const onLanguageChange = vi.fn();
    render(
      <LanguageSwitcher
        {...defaultProps}
        onLanguageChange={onLanguageChange}
        displayStyle="flags-only"
      />
    );
    fireEvent.click(screen.getByLabelText('Spanish'));
    expect(onLanguageChange).toHaveBeenCalledWith('es');
  });

  // 5. compact style renders current language code
  it('compact style renders current language code', () => {
    render(
      <LanguageSwitcher
        {...defaultProps}
        displayStyle="compact"
      />
    );
    expect(screen.getByText('EN')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Change language' })).toBeDefined();
  });

  // 6. compact style cycles to next language on click
  it('compact style cycles to next language on click', () => {
    const onLanguageChange = vi.fn();
    render(
      <LanguageSwitcher
        {...defaultProps}
        onLanguageChange={onLanguageChange}
        displayStyle="compact"
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Change language' }));
    expect(onLanguageChange).toHaveBeenCalledWith('es');
  });

  // 7. full-names style renders nativeName in dropdown trigger
  it('full-names style renders nativeName in dropdown trigger', () => {
    render(
      <LanguageSwitcher
        {...defaultProps}
        displayStyle="full-names"
      />
    );
    expect(screen.getByText('English')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Select language' })).toBeDefined();
  });

  // 8. full-names style opens dropdown on click (check listbox role)
  it('full-names style opens dropdown on click', () => {
    render(
      <LanguageSwitcher
        {...defaultProps}
        displayStyle="full-names"
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Select language' }));
    expect(screen.getByRole('listbox')).toBeDefined();
  });

  // 9. full-names style calls onLanguageChange when option clicked
  it('full-names style calls onLanguageChange when option clicked', () => {
    const onLanguageChange = vi.fn();
    render(
      <LanguageSwitcher
        {...defaultProps}
        onLanguageChange={onLanguageChange}
        displayStyle="full-names"
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Select language' }));
    fireEvent.click(screen.getByText('Français'));
    expect(onLanguageChange).toHaveBeenCalledWith('fr');
  });

  // 10. full-names style shows check icon for active language
  it('full-names style shows check icon for active language', () => {
    render(
      <LanguageSwitcher
        {...defaultProps}
        displayStyle="full-names"
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Select language' }));

    const options = screen.getAllByRole('option');
    const englishOption = options.find(opt => opt.textContent?.includes('English'));
    expect(englishOption?.getAttribute('aria-selected')).toBe('true');

    // The Check icon is rendered as an SVG inside the active option
    const svg = englishOption?.querySelector('svg');
    expect(svg).not.toBeNull();

    // Inactive options should not have the check icon
    const spanishOption = options.find(opt => opt.textContent?.includes('Español'));
    expect(spanishOption?.getAttribute('aria-selected')).toBe('false');
    const spanishSvg = spanishOption?.querySelector('svg');
    expect(spanishSvg).toBeNull();
  });

  // 11. default dropdown style renders language code
  it('default dropdown style renders language code', () => {
    render(<LanguageSwitcher {...defaultProps} />);
    expect(screen.getByText('EN')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Select language' })).toBeDefined();
  });

  // 12. default dropdown opens on click
  it('default dropdown opens on click', () => {
    render(<LanguageSwitcher {...defaultProps} />);
    fireEvent.click(screen.getByRole('button', { name: 'Select language' }));
    expect(screen.getByRole('listbox')).toBeDefined();
  });

  // 13. default dropdown calls onLanguageChange when option clicked
  it('default dropdown calls onLanguageChange when option clicked', () => {
    const onLanguageChange = vi.fn();
    render(
      <LanguageSwitcher
        {...defaultProps}
        onLanguageChange={onLanguageChange}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Select language' }));
    fireEvent.click(screen.getByText('Español'));
    expect(onLanguageChange).toHaveBeenCalledWith('es');
  });

  // 14. closes dropdown on escape key
  it('closes dropdown on escape key', () => {
    render(<LanguageSwitcher {...defaultProps} />);
    fireEvent.click(screen.getByRole('button', { name: 'Select language' }));
    expect(screen.getByRole('listbox')).toBeDefined();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('listbox')).toBeNull();
  });

  // 15. closes dropdown on outside click
  it('closes dropdown on outside click', () => {
    render(
      <div>
        <div data-testid="outside">Outside</div>
        <LanguageSwitcher {...defaultProps} />
      </div>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Select language' }));
    expect(screen.getByRole('listbox')).toBeDefined();

    fireEvent.mouseDown(screen.getByTestId('outside'));

    expect(screen.queryByRole('listbox')).toBeNull();
  });

  // 16. default dropdown shows checkmark for active language
  it('default dropdown shows check icon for active language', () => {
    render(<LanguageSwitcher {...defaultProps} />);
    fireEvent.click(screen.getByRole('button', { name: 'Select language' }));

    const options = screen.getAllByRole('option');
    const englishOption = options.find(opt => opt.getAttribute('aria-selected') === 'true');
    expect(englishOption).toBeDefined();
    // Active option should have an SVG (Check icon)
    const svg = englishOption?.querySelector('svg');
    expect(svg).not.toBeNull();

    // Inactive option should NOT have SVG
    const spanishOption = options.find(opt => opt.textContent?.includes('Español'));
    expect(spanishOption?.getAttribute('aria-selected')).toBe('false');
    expect(spanishOption?.querySelector('svg')).toBeNull();
  });

  // 17. flags-only uses fallback globe for unknown language
  it('flags-only uses fallback for unknown language', () => {
    render(
      <LanguageSwitcher
        {...defaultProps}
        enabledLanguages={['en', 'zz']}
        displayStyle="flags-only"
      />
    );
    // Unknown language 'zz' returns null from mock, so aria-label falls back to langCode
    expect(screen.getByLabelText('zz')).toBeDefined();
    // The button for unknown language should show the globe fallback
    const unknownButton = screen.getByLabelText('zz');
    expect(unknownButton.textContent).toContain('🌐');
  });

  // 18. compact style uses fallback globe for unknown currentLanguage
  it('compact style uses fallback when currentLang is unknown', () => {
    render(
      <LanguageSwitcher
        {...defaultProps}
        currentLanguage="zz"
        enabledLanguages={['en', 'zz']}
        displayStyle="compact"
      />
    );
    const button = screen.getByRole('button', { name: 'Change language' });
    expect(button.textContent).toContain('🌐');
    expect(button.textContent).toContain('ZZ');
  });

  // 19. full-names uses fallback for unknown currentLanguage in trigger
  it('full-names uses fallback for unknown currentLanguage', () => {
    render(
      <LanguageSwitcher
        {...defaultProps}
        currentLanguage="zz"
        enabledLanguages={['en', 'zz']}
        displayStyle="full-names"
      />
    );
    const button = screen.getByRole('button', { name: 'Select language' });
    // Falls back to currentLanguage when nativeName is not available
    expect(button.textContent).toContain('zz');
    expect(button.textContent).toContain('🌐');
  });

  // 20. full-names dropdown shows fallback for unknown language option
  it('full-names dropdown shows fallback for unknown language', () => {
    render(
      <LanguageSwitcher
        {...defaultProps}
        enabledLanguages={['en', 'zz']}
        displayStyle="full-names"
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Select language' }));
    const options = screen.getAllByRole('option');
    const unknownOption = options.find(opt => opt.textContent?.includes('zz'));
    expect(unknownOption).toBeDefined();
    // Should show globe fallback for flag
    expect(unknownOption?.textContent).toContain('🌐');
  });

  // 21. default dropdown shows fallback for unknown language in trigger and options
  it('default dropdown shows fallback for unknown currentLanguage', () => {
    render(
      <LanguageSwitcher
        {...defaultProps}
        currentLanguage="zz"
        enabledLanguages={['en', 'zz']}
      />
    );
    const button = screen.getByRole('button', { name: 'Select language' });
    // Falls back to currentLanguage.toUpperCase() when code is not available
    expect(button.textContent).toContain('ZZ');
    expect(button.textContent).toContain('🌐');

    // Open dropdown and verify fallback in options
    fireEvent.click(button);
    const options = screen.getAllByRole('option');
    const unknownOption = options.find(opt => opt.textContent?.includes('zz'));
    expect(unknownOption).toBeDefined();
    expect(unknownOption?.textContent).toContain('🌐');
  });
});
