import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Mutable mock state for useEditorLanguage
let mockEditorLanguage = {
  currentLanguage: 'en',
  isDefaultLanguage: true,
  getTranslatedValue: (page: any, field: string) => (page as any)[field] || '',
  updateTranslation: (page: any, field: string, value: any) => ({ ...page, [field]: value }),
  hasTranslation: () => false,
};

vi.mock('@/contexts/EditorLanguageContext', () => ({
  useEditorLanguage: () => mockEditorLanguage,
}));

// Mock LanguageSelectorInline
vi.mock('../LanguageSelectorInline', () => ({
  LanguageSelectorInline: () => <div data-testid="lang-selector-inline" />,
}));

// Mock LanguageEditor
vi.mock('../LanguageEditor', () => ({
  LanguageEditor: () => <div data-testid="language-editor" />,
}));

// Mock Select as native HTML
vi.mock('@/components/ui/select', () => ({
  Select: ({ children, onValueChange, value }: any) => (
    <select data-testid="select" value={value || ''} onChange={(e: any) => onValueChange?.(e.target.value)}>
      {children}
    </select>
  ),
  SelectTrigger: ({ children }: any) => <>{children}</>,
  SelectValue: ({ placeholder }: any) => <option value="">{placeholder}</option>,
  SelectContent: ({ children }: any) => <>{children}</>,
  SelectItem: ({ children, value }: any) => <option value={value}>{children}</option>,
}));

import { ContentEditor } from '../ContentEditor';

const basePage = {
  id: 'page-1',
  owner_id: 'user-1',
  title: 'My Dance Event',
  tagline: 'An unforgettable experience',
  location_text: 'Barcelona, Spain',
  hero_layout: 'centered',
  hero_height: 'full',
  show_hero_title: true,
  show_hero_tagline: true,
  show_hero_location: true,
  show_hero_dates: true,
  show_hero_logo: false,
  show_media_card: false,
  main_cta_label: 'Get Tickets',
  main_cta_type: 'url',
  main_cta_target: 'https://example.com',
  sections: [
    { id: 1, type: 'about', label: 'About', show: true },
  ],
};

describe('ContentEditor', () => {
  beforeEach(() => {
    // Reset to default language mock state
    mockEditorLanguage = {
      currentLanguage: 'en',
      isDefaultLanguage: true,
      getTranslatedValue: (page: any, field: string) => (page as any)[field] || '',
      updateTranslation: (page: any, field: string, value: any) => ({ ...page, [field]: value }),
      hasTranslation: () => false,
    };
  });

  it('renders Hero Section heading', () => {
    render(<ContentEditor page={basePage as any} setPage={vi.fn()} />);
    expect(screen.getByText('Hero Section')).toBeInTheDocument();
  });

  it('renders title input with value', () => {
    render(<ContentEditor page={basePage as any} setPage={vi.fn()} />);
    const input = screen.getByLabelText('Title') as HTMLInputElement;
    expect(input.value).toBe('My Dance Event');
  });

  it('renders tagline input with value', () => {
    render(<ContentEditor page={basePage as any} setPage={vi.fn()} />);
    const input = screen.getByLabelText('Tagline') as HTMLInputElement;
    expect(input.value).toBe('An unforgettable experience');
  });

  it('renders location input with value', () => {
    render(<ContentEditor page={basePage as any} setPage={vi.fn()} />);
    const input = screen.getByLabelText('Location') as HTMLInputElement;
    expect(input.value).toBe('Barcelona, Spain');
  });

  it('renders layout style selector', () => {
    render(<ContentEditor page={basePage as any} setPage={vi.fn()} />);
    expect(screen.getByText('Layout Style')).toBeInTheDocument();
  });

  it('renders height selector', () => {
    render(<ContentEditor page={basePage as any} setPage={vi.fn()} />);
    expect(screen.getByText('Height')).toBeInTheDocument();
  });

  it('renders Show Title toggle', () => {
    render(<ContentEditor page={basePage as any} setPage={vi.fn()} />);
    expect(screen.getByText('Show Title')).toBeInTheDocument();
  });

  it('renders Show Tagline toggle', () => {
    render(<ContentEditor page={basePage as any} setPage={vi.fn()} />);
    expect(screen.getByText('Show Tagline')).toBeInTheDocument();
  });

  it('renders Call to Action heading', () => {
    render(<ContentEditor page={basePage as any} setPage={vi.fn()} />);
    expect(screen.getByText('Call to Action')).toBeInTheDocument();
  });

  it('renders CTA button label input', () => {
    render(<ContentEditor page={basePage as any} setPage={vi.fn()} />);
    const input = screen.getByLabelText('Button Label') as HTMLInputElement;
    expect(input.value).toBe('Get Tickets');
  });

  it('renders Languages heading with LanguageEditor', () => {
    render(<ContentEditor page={basePage as any} setPage={vi.fn()} />);
    expect(screen.getByText('Languages')).toBeInTheDocument();
    expect(screen.getByTestId('language-editor')).toBeInTheDocument();
  });

  it('calls setPage when title is changed', async () => {
    const user = userEvent.setup();
    const setPage = vi.fn();
    render(<ContentEditor page={{ ...basePage, title: '' } as any} setPage={setPage} />);

    const input = screen.getByLabelText('Title');
    await user.type(input, 'New Title');

    expect(setPage).toHaveBeenCalled();
    const lastCall = setPage.mock.calls[setPage.mock.calls.length - 1][0];
    expect(lastCall.title).toContain('e'); // last char of "New Title"
  });

  it('changes hero layout via select', () => {
    const setPage = vi.fn();
    render(<ContentEditor page={basePage as any} setPage={setPage} />);

    const selects = screen.getAllByTestId('select');
    const layoutSelect = selects.find(s => (s as HTMLSelectElement).value === 'centered');
    expect(layoutSelect).toBeTruthy();

    fireEvent.change(layoutSelect!, { target: { value: 'split' } });
    expect(setPage).toHaveBeenCalledWith(expect.objectContaining({ hero_layout: 'split' }));
  });

  it('changes hero height via select', () => {
    const setPage = vi.fn();
    render(<ContentEditor page={basePage as any} setPage={setPage} />);

    const selects = screen.getAllByTestId('select');
    const heightSelect = selects.find(s => (s as HTMLSelectElement).value === 'full');
    expect(heightSelect).toBeTruthy();

    fireEvent.change(heightSelect!, { target: { value: 'medium' } });
    expect(setPage).toHaveBeenCalledWith(expect.objectContaining({ hero_height: 'medium' }));
  });

  it('changes CTA type from url to whatsapp', () => {
    const setPage = vi.fn();
    render(<ContentEditor page={basePage as any} setPage={setPage} />);

    const selects = screen.getAllByTestId('select');
    const ctaTypeSelect = selects.find(s => (s as HTMLSelectElement).value === 'url');
    expect(ctaTypeSelect).toBeTruthy();

    fireEvent.change(ctaTypeSelect!, { target: { value: 'whatsapp' } });
    expect(setPage).toHaveBeenCalledWith(expect.objectContaining({ main_cta_type: 'whatsapp' }));
  });

  it('shows Phone Number label when CTA type is whatsapp', () => {
    const page = { ...basePage, main_cta_type: 'whatsapp' };
    render(<ContentEditor page={page as any} setPage={vi.fn()} />);
    expect(screen.getByText('Phone Number')).toBeInTheDocument();
  });

  it('shows Select Section label when CTA type is scroll-to-section', () => {
    const page = { ...basePage, main_cta_type: 'scroll-to-section' };
    render(<ContentEditor page={page as any} setPage={vi.fn()} />);
    expect(screen.getByText('Select Section')).toBeInTheDocument();
  });

  it('renders scroll-to-section select with only visible sections', () => {
    const page = {
      ...basePage,
      main_cta_type: 'scroll-to-section',
      sections: [
        { id: 1, type: 'about', label: 'About', show: true },
        { id: 2, type: 'gallery', label: 'Gallery', show: true },
        { id: 3, type: 'hidden', label: 'Hidden', show: false },
      ],
    };
    render(<ContentEditor page={page as any} setPage={vi.fn()} />);
    expect(screen.getByText('About')).toBeInTheDocument();
    expect(screen.getByText('Gallery')).toBeInTheDocument();
    expect(screen.queryByText('Hidden')).not.toBeInTheDocument();
  });

  it('updates CTA target input for url type', async () => {
    const user = userEvent.setup();
    const setPage = vi.fn();
    render(<ContentEditor page={{ ...basePage, main_cta_target: '' } as any} setPage={setPage} />);

    const targetInput = screen.getByLabelText('Target URL');
    await user.type(targetInput, 'https://new.com');

    expect(setPage).toHaveBeenCalled();
    const lastCall = setPage.mock.calls[setPage.mock.calls.length - 1][0];
    expect(lastCall.main_cta_target).toBeDefined();
  });

  it('shows media card toggle for split layout', () => {
    const page = { ...basePage, hero_layout: 'split' };
    render(<ContentEditor page={page as any} setPage={vi.fn()} />);
    expect(screen.getByText('Show Media Card')).toBeInTheDocument();
  });

  it('hides media card toggle for centered layout', () => {
    const page = { ...basePage, hero_layout: 'centered' };
    render(<ContentEditor page={page as any} setPage={vi.fn()} />);
    expect(screen.queryByText('Show Media Card')).not.toBeInTheDocument();
  });

  it('shows media card toggle for stacked layout', () => {
    const page = { ...basePage, hero_layout: 'stacked' };
    render(<ContentEditor page={page as any} setPage={vi.fn()} />);
    expect(screen.getByText('Show Media Card')).toBeInTheDocument();
  });

  it('updates start_date when date input changes', () => {
    const setPage = vi.fn();
    render(<ContentEditor page={basePage as any} setPage={setPage} />);

    const startDateInput = screen.getByLabelText('Start Date');
    fireEvent.change(startDateInput, { target: { value: '2026-06-15' } });

    expect(setPage).toHaveBeenCalled();
    const call = setPage.mock.calls[0][0];
    expect(call.start_date).toContain('2026-06-15');
  });

  it('clears start_date when date input is emptied', () => {
    const page = { ...basePage, start_date: '2026-06-15T00:00:00.000Z' };
    const setPage = vi.fn();
    render(<ContentEditor page={page as any} setPage={setPage} />);

    const startDateInput = screen.getByLabelText('Start Date');
    fireEvent.change(startDateInput, { target: { value: '' } });

    expect(setPage).toHaveBeenCalledWith(expect.objectContaining({ start_date: null }));
  });

  it('updates end_date when date input changes', () => {
    const setPage = vi.fn();
    render(<ContentEditor page={basePage as any} setPage={setPage} />);

    const endDateInput = screen.getByLabelText('End Date');
    fireEvent.change(endDateInput, { target: { value: '2026-07-20' } });

    expect(setPage).toHaveBeenCalled();
    const call = setPage.mock.calls[0][0];
    expect(call.end_date).toContain('2026-07-20');
  });

  it('does not show translation badges when isDefaultLanguage is true', () => {
    render(<ContentEditor page={basePage as any} setPage={vi.fn()} />);
    expect(screen.queryByText('Translated')).not.toBeInTheDocument();
    expect(screen.queryByText('Not translated')).not.toBeInTheDocument();
  });

  it('updates hero_image_alt when alt text input changes', async () => {
    const user = userEvent.setup();
    const setPage = vi.fn();
    render(<ContentEditor page={{ ...basePage, hero_image_alt: '' } as any} setPage={setPage} />);

    const altInput = screen.getByLabelText('Hero Image Alt Text');
    await user.type(altInput, 'Dance event photo');

    expect(setPage).toHaveBeenCalled();
    const lastCall = setPage.mock.calls[setPage.mock.calls.length - 1][0];
    expect(lastCall.hero_image_alt).toBeDefined();
  });
});

describe('ContentEditor - switch handlers and additional onChange', () => {
  beforeEach(() => {
    mockEditorLanguage = {
      currentLanguage: 'en',
      isDefaultLanguage: true,
      getTranslatedValue: (page: any, field: string) => (page as any)[field] || '',
      updateTranslation: (page: any, field: string, value: any) => ({ ...page, [field]: value }),
      hasTranslation: () => false,
    };
  });

  it('calls setPage when Show Media Card switch is toggled (line 131)', async () => {
    const user = userEvent.setup();
    const setPage = vi.fn();
    const page = { ...basePage, hero_layout: 'split', show_media_card: false };
    render(<ContentEditor page={page as any} setPage={setPage} />);

    const mediaCardSwitch = screen.getByLabelText('Show Media Card');
    await user.click(mediaCardSwitch);

    expect(setPage).toHaveBeenCalledWith(expect.objectContaining({ show_media_card: true }));
  });

  it('calls setPage when Show Logo in Hero switch is toggled (line 147)', async () => {
    const user = userEvent.setup();
    const setPage = vi.fn();
    const page = { ...basePage, show_hero_logo: false };
    render(<ContentEditor page={page as any} setPage={setPage} />);

    const logoSwitch = screen.getByLabelText('Show Logo in Hero');
    await user.click(logoSwitch);

    expect(setPage).toHaveBeenCalledWith(expect.objectContaining({ show_hero_logo: true }));
  });

  it('calls setPage when Show Title switch is toggled (line 162)', async () => {
    const user = userEvent.setup();
    const setPage = vi.fn();
    const page = { ...basePage, show_hero_title: true };
    render(<ContentEditor page={page as any} setPage={setPage} />);

    const titleSwitch = screen.getByLabelText('Show Title');
    await user.click(titleSwitch);

    expect(setPage).toHaveBeenCalledWith(expect.objectContaining({ show_hero_title: false }));
  });

  it('calls setPage when Show Tagline switch is toggled (line 177)', async () => {
    const user = userEvent.setup();
    const setPage = vi.fn();
    const page = { ...basePage, show_hero_tagline: true };
    render(<ContentEditor page={page as any} setPage={setPage} />);

    const taglineSwitch = screen.getByLabelText('Show Tagline');
    await user.click(taglineSwitch);

    expect(setPage).toHaveBeenCalledWith(expect.objectContaining({ show_hero_tagline: false }));
  });

  it('calls setPage when Show Location switch is toggled (line 192)', async () => {
    const user = userEvent.setup();
    const setPage = vi.fn();
    const page = { ...basePage, show_hero_location: true };
    render(<ContentEditor page={page as any} setPage={setPage} />);

    const locationSwitch = screen.getByLabelText('Show Location');
    await user.click(locationSwitch);

    expect(setPage).toHaveBeenCalledWith(expect.objectContaining({ show_hero_location: false }));
  });

  it('calls setPage when Show Dates switch is toggled (line 207)', async () => {
    const user = userEvent.setup();
    const setPage = vi.fn();
    const page = { ...basePage, show_hero_dates: true };
    render(<ContentEditor page={page as any} setPage={setPage} />);

    const datesSwitch = screen.getByLabelText('Show Dates');
    await user.click(datesSwitch);

    expect(setPage).toHaveBeenCalledWith(expect.objectContaining({ show_hero_dates: false }));
  });

  it('calls setPage when tagline is changed (line 238)', async () => {
    const user = userEvent.setup();
    const setPage = vi.fn();
    render(<ContentEditor page={{ ...basePage, tagline: '' } as any} setPage={setPage} />);

    const input = screen.getByLabelText('Tagline');
    await user.type(input, 'Dance all night');

    expect(setPage).toHaveBeenCalled();
    const lastCall = setPage.mock.calls[setPage.mock.calls.length - 1][0];
    expect(lastCall.tagline).toBeDefined();
  });

  it('calls setPage when location is changed (line 254)', async () => {
    const user = userEvent.setup();
    const setPage = vi.fn();
    render(<ContentEditor page={{ ...basePage, location_text: '' } as any} setPage={setPage} />);

    const input = screen.getByLabelText('Location');
    await user.type(input, 'Madrid, Spain');

    expect(setPage).toHaveBeenCalled();
    const lastCall = setPage.mock.calls[setPage.mock.calls.length - 1][0];
    expect(lastCall.location_text).toBeDefined();
  });

  it('calls setPage when CTA button label is changed (line 309)', async () => {
    const user = userEvent.setup();
    const setPage = vi.fn();
    render(<ContentEditor page={{ ...basePage, main_cta_label: '' } as any} setPage={setPage} />);

    const input = screen.getByLabelText('Button Label');
    await user.type(input, 'Buy Now');

    expect(setPage).toHaveBeenCalled();
    const lastCall = setPage.mock.calls[setPage.mock.calls.length - 1][0];
    expect(lastCall.main_cta_label).toBeDefined();
  });

  it('calls setPage when CTA scroll-to-section target is selected (line 342)', () => {
    const setPage = vi.fn();
    const page = {
      ...basePage,
      main_cta_type: 'scroll-to-section',
      main_cta_target: '',
      sections: [
        { id: 1, type: 'about', label: 'About', show: true },
        { id: 2, type: 'gallery', label: 'Gallery', show: true },
      ],
    };
    render(<ContentEditor page={page as any} setPage={setPage} />);

    // The scroll-to-section target select should be rendered. Find the select with empty value for cta_target.
    const selects = screen.getAllByTestId('select');
    const ctaTargetSelect = selects.find(s => {
      const sel = s as HTMLSelectElement;
      // The CTA target select for scroll-to-section has section options
      return sel.querySelector('option[value="1"]') !== null;
    });
    expect(ctaTargetSelect).toBeTruthy();

    fireEvent.change(ctaTargetSelect!, { target: { value: '2' } });
    expect(setPage).toHaveBeenCalledWith(expect.objectContaining({ main_cta_target: '2' }));
  });
});

describe('ContentEditor - non-default language', () => {
  it('shows "Not translated" badges when hasTranslation returns false', () => {
    mockEditorLanguage = {
      currentLanguage: 'es',
      isDefaultLanguage: false,
      getTranslatedValue: (page: any, field: string) => (page as any)[field] || '',
      updateTranslation: (page: any, field: string, value: any) => ({ ...page, [field]: value }),
      hasTranslation: () => false,
    };

    render(<ContentEditor page={basePage as any} setPage={vi.fn()} />);
    const badges = screen.getAllByText('Not translated');
    // title, tagline, location, cta_label all have TranslationIndicator
    expect(badges.length).toBe(4);
  });

  it('shows "Translated" badges when hasTranslation returns true', () => {
    mockEditorLanguage = {
      currentLanguage: 'es',
      isDefaultLanguage: false,
      getTranslatedValue: (_page: any, _field: string) => 'Translated value',
      updateTranslation: (page: any, field: string, value: any) => ({ ...page, [field]: value }),
      hasTranslation: () => true,
    };

    render(<ContentEditor page={basePage as any} setPage={vi.fn()} />);
    const badges = screen.getAllByText('Translated');
    expect(badges.length).toBe(4);
  });
});
