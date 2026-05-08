import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockSetCurrentLanguage = vi.fn();
const mockCopyFromDefault = vi.fn((page: any) => ({ ...page, _copied: true }));
let mockCurrentLanguage = 'en';
let mockIsDefaultLanguage = true;

vi.mock('@/contexts/EditorLanguageContext', () => ({
  useEditorLanguage: () => ({
    currentLanguage: mockCurrentLanguage,
    setCurrentLanguage: mockSetCurrentLanguage,
    isDefaultLanguage: mockIsDefaultLanguage,
    copyFromDefault: mockCopyFromDefault,
  }),
}));

vi.mock('@/lib/public/languages', () => ({
  getLanguageByCode: (code: string) => {
    const langs: Record<string, any> = {
      en: { code: 'en', name: 'English', nativeName: 'English', flag: '\u{1F1EC}\u{1F1E7}' },
      es: { code: 'es', name: 'Spanish', nativeName: 'Espa\u00f1ol', flag: '\u{1F1EA}\u{1F1F8}' },
    };
    return langs[code] || null;
  },
}));

import { LanguageSelectorInline } from '../LanguageSelectorInline';

const basePage = {
  id: 'page-1',
  owner_id: 'user-1',
  title: 'Test',
  default_language: 'en',
  enabled_languages: ['en', 'es'],
  sections: [],
} as any;

describe('LanguageSelectorInline', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCurrentLanguage = 'en';
    mockIsDefaultLanguage = true;
  });

  it('renders editing language label', () => {
    render(<LanguageSelectorInline page={basePage} setPage={vi.fn()} />);
    expect(screen.getByText('Editing Language')).toBeInTheDocument();
  });

  it('renders language buttons for all enabled languages', () => {
    render(<LanguageSelectorInline page={basePage} setPage={vi.fn()} />);
    expect(screen.getByText('English')).toBeInTheDocument();
    expect(screen.getByText('Espa\u00f1ol')).toBeInTheDocument();
  });

  it('shows "Default" label for the default language', () => {
    render(<LanguageSelectorInline page={basePage} setPage={vi.fn()} />);
    expect(screen.getByText('Default')).toBeInTheDocument();
  });

  it('shows "Active" badge for the current language', () => {
    render(<LanguageSelectorInline page={basePage} setPage={vi.fn()} />);
    expect(screen.getByText('Active')).toBeInTheDocument();
  });

  it('calls setCurrentLanguage when a language button is clicked', async () => {
    render(<LanguageSelectorInline page={basePage} setPage={vi.fn()} />);

    // Click on the Spanish button
    const esButton = screen.getByText('Espa\u00f1ol').closest('button')!;
    await userEvent.click(esButton);

    expect(mockSetCurrentLanguage).toHaveBeenCalledWith('es');
  });

  it('does not show copy from default section when editing default language', () => {
    mockIsDefaultLanguage = true;
    render(<LanguageSelectorInline page={basePage} setPage={vi.fn()} />);
    expect(screen.queryByText('Copy')).not.toBeInTheDocument();
  });

  it('shows copy from default section when editing non-default language', () => {
    mockCurrentLanguage = 'es';
    mockIsDefaultLanguage = false;
    render(<LanguageSelectorInline page={basePage} setPage={vi.fn()} />);
    expect(screen.getByText('Copy')).toBeInTheDocument();
    expect(screen.getByText(/Copy from/)).toBeInTheDocument();
  });

  it('calls copyFromDefault and setPage when Copy button is clicked', async () => {
    mockCurrentLanguage = 'es';
    mockIsDefaultLanguage = false;
    const setPage = vi.fn();
    render(<LanguageSelectorInline page={basePage} setPage={setPage} />);

    await userEvent.click(screen.getByText('Copy'));

    expect(mockCopyFromDefault).toHaveBeenCalledWith(basePage);
    expect(setPage).toHaveBeenCalledWith(expect.objectContaining({ _copied: true }));
  });

  it('renders with single language page', () => {
    const singleLangPage = { ...basePage, enabled_languages: ['en'] };
    render(<LanguageSelectorInline page={singleLangPage} setPage={vi.fn()} />);
    expect(screen.getByText('English')).toBeInTheDocument();
  });

  it('falls back to ["en"] when page has no enabled_languages', () => {
    const noLangsPage = { ...basePage, enabled_languages: undefined, default_language: undefined };
    render(<LanguageSelectorInline page={noLangsPage} setPage={vi.fn()} />);
    // Falls back to ["en"] for enabled_languages and "en" for default_language
    expect(screen.getByText('English')).toBeInTheDocument();
  });

  it('skips unknown language codes (if !lang return null)', () => {
    const unknownLangPage = { ...basePage, enabled_languages: ['en', 'zz'] };
    render(<LanguageSelectorInline page={unknownLangPage} setPage={vi.fn()} />);
    // 'en' should render, 'zz' should be skipped (getLanguageByCode returns null)
    expect(screen.getByText('English')).toBeInTheDocument();
    // Only one language button should be rendered (unknown 'zz' is filtered out)
    const buttons = screen.getAllByRole('button');
    // Should only have the 'en' language button
    expect(buttons).toHaveLength(1);
  });

  it('falls back to "en" for default_language when page.default_language is undefined', () => {
    mockCurrentLanguage = 'es';
    mockIsDefaultLanguage = false;
    const noDefaultPage = { ...basePage, default_language: undefined };
    render(<LanguageSelectorInline page={noDefaultPage} setPage={vi.fn()} />);
    // Should show "Copy from English" since defaultLanguage falls back to "en"
    expect(screen.getByText(/Copy from/)).toBeInTheDocument();
  });
});
