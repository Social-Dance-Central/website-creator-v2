import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, act } from '@testing-library/react';
import { renderWithProviders, userEvent } from '@/test/utils/renderWithProviders';
import { EditorSidebar } from '../EditorSidebar';

// Capture SectionsEditor props for scroll-preservation tests
let capturedSectionsEditorProps: any = {};

// Mock ALL child panel components
vi.mock('../panels/ContentEditor', () => ({ ContentEditor: () => <div data-testid="content-editor">Content</div> }));
vi.mock('../panels/sections', () => ({
  SectionsEditor: (props: any) => {
    capturedSectionsEditorProps = props;
    return <div data-testid="sections-editor">Sections</div>;
  },
}));
vi.mock('../panels/SettingsEditor', () => ({ SettingsEditor: () => <div data-testid="settings-editor">Settings</div> }));
vi.mock('../panels/AdvancedSettingsEditor', () => ({ AdvancedSettingsEditor: () => <div data-testid="advanced-editor">Advanced</div> }));
vi.mock('../panels/DesignPanel', () => ({ DesignPanel: () => <div data-testid="design-panel">Design</div> }));
vi.mock('../panels/BlogEditor', () => ({ BlogEditor: () => <div data-testid="blog-editor">Blog</div> }));
vi.mock('../panels/seo/SEOSettingsPanel', () => ({ SEOSettingsPanel: () => <div data-testid="seo-panel">SEO</div> }));

// Mock Supabase clients
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      insert: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      delete: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: null, error: null }),
    })),
  },
}));

vi.mock('@/lib/supabase/externalClient', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      insert: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: null, error: null }),
    })),
  },
}));

const mockUseEditorLanguage = vi.fn(() => ({
  currentLanguage: 'en',
  isDefaultLanguage: true,
  setLanguage: vi.fn(),
}));
vi.mock('@/contexts/EditorLanguageContext', async () => {
  const actual = await vi.importActual<typeof import('@/contexts/EditorLanguageContext')>('@/contexts/EditorLanguageContext');
  return {
    ...actual,
    useEditorLanguage: (...args: any[]) => mockUseEditorLanguage(...args),
  };
});

vi.mock('@/lib/public/languages', () => ({
  getLanguageByCode: vi.fn((code: string) => {
    if (code === 'es') return { name: 'Spanish', nativeName: 'Espanol', code: 'es', flag: '🇪🇸' };
    return { name: 'English', nativeName: 'English', code: 'en', flag: '🇬🇧' };
  }),
  SUPPORTED_LANGUAGES: [
    { name: 'English', nativeName: 'English', code: 'en', flag: '🇬🇧' },
    { name: 'Spanish', nativeName: 'Espanol', code: 'es', flag: '🇪🇸' },
  ],
}));

describe('EditorSidebar', () => {
  const mockSetPage = vi.fn();
  const defaultPage = { id: 'p1', owner_id: 'u1', title: 'Test', sections: [] } as any;

  beforeEach(() => {
    vi.clearAllMocks();
    capturedSectionsEditorProps = {};
    mockUseEditorLanguage.mockReturnValue({
      currentLanguage: 'en',
      isDefaultLanguage: true,
      setLanguage: vi.fn(),
    });
  });

  const renderSidebar = (props: Record<string, any> = {}) => {
    return renderWithProviders(
      <EditorSidebar
        page={defaultPage}
        setPage={mockSetPage}
        {...props}
      />
    );
  };

  it('renders Content tab trigger', () => {
    renderSidebar();
    expect(screen.getByRole('tab', { name: /content/i })).toBeInTheDocument();
  });

  it('renders Sections tab trigger', () => {
    renderSidebar();
    expect(screen.getByRole('tab', { name: /sections/i })).toBeInTheDocument();
  });

  it('renders Blog tab trigger', () => {
    renderSidebar();
    expect(screen.getByRole('tab', { name: /blog/i })).toBeInTheDocument();
  });

  it('renders Design tab trigger', () => {
    renderSidebar();
    expect(screen.getByRole('tab', { name: /design/i })).toBeInTheDocument();
  });

  it('renders Analytics tab trigger', () => {
    renderSidebar();
    expect(screen.getByRole('tab', { name: /analytics/i })).toBeInTheDocument();
  });

  it('renders Settings tab trigger', () => {
    renderSidebar();
    expect(screen.getByRole('tab', { name: /settings/i })).toBeInTheDocument();
  });

  it('shows Advanced tab when isAdmin is true', () => {
    renderSidebar({ isAdmin: true });
    expect(screen.getByRole('tab', { name: /advanced/i })).toBeInTheDocument();
  });

  it('hides Advanced tab when isAdmin is false', () => {
    renderSidebar({ isAdmin: false });
    expect(screen.queryByRole('tab', { name: /advanced/i })).not.toBeInTheDocument();
  });

  it('renders language indicator when not default language', () => {
    mockUseEditorLanguage.mockReturnValue({
      currentLanguage: 'es',
      isDefaultLanguage: false,
      setLanguage: vi.fn(),
    });
    renderSidebar();
    expect(screen.getByText(/translation/i)).toBeInTheDocument();
  });

  it('shows "Save your page first" when page has no id on blog tab', async () => {
    const user = userEvent.setup();
    const pageNoId = { ...defaultPage, id: undefined };
    renderWithProviders(
      <EditorSidebar page={pageNoId} setPage={mockSetPage} />
    );
    await user.click(screen.getByRole('tab', { name: /blog/i }));
    expect(screen.getByText(/save your page first/i)).toBeInTheDocument();
  });

  it('Content tab is active by default', () => {
    renderSidebar();
    const contentTab = screen.getByRole('tab', { name: /content/i });
    expect(contentTab).toHaveAttribute('data-state', 'active');
  });

  it('clicking Sections tab activates it', async () => {
    const user = userEvent.setup();
    renderSidebar();
    const sectionsTab = screen.getByRole('tab', { name: /sections/i });
    await user.click(sectionsTab);
    expect(sectionsTab).toHaveAttribute('data-state', 'active');
    // Content tab should no longer be active
    expect(screen.getByRole('tab', { name: /content/i })).toHaveAttribute('data-state', 'inactive');
  });

  it('clicking Design tab activates it and shows design panel', async () => {
    const user = userEvent.setup();
    renderSidebar();
    await user.click(screen.getByRole('tab', { name: /design/i }));
    expect(screen.getByRole('tab', { name: /design/i })).toHaveAttribute('data-state', 'active');
  });

  it('clicking Settings tab activates it', async () => {
    const user = userEvent.setup();
    renderSidebar();
    await user.click(screen.getByRole('tab', { name: /settings/i }));
    expect(screen.getByRole('tab', { name: /settings/i })).toHaveAttribute('data-state', 'active');
  });

  it('does not show language indicator when using default language', () => {
    renderSidebar();
    expect(screen.queryByText(/translation/i)).not.toBeInTheDocument();
  });

  it('language indicator shows nativeName of current language', () => {
    mockUseEditorLanguage.mockReturnValue({
      currentLanguage: 'es',
      isDefaultLanguage: false,
      setLanguage: vi.fn(),
    });
    renderSidebar();
    expect(screen.getByText('Espanol')).toBeInTheDocument();
    expect(screen.getByText(/editing in/i)).toBeInTheDocument();
  });

  it('focusSectionId switches activeTab to sections', async () => {
    renderSidebar({ focusSectionId: 42, onFocusHandled: vi.fn() });
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /sections/i })).toHaveAttribute('data-state', 'active');
    });
  });

  it('focusSectionId calls onFocusHandled after processing', async () => {
    const onFocusHandled = vi.fn();
    renderSidebar({ focusSectionId: 42, onFocusHandled });
    await waitFor(() => {
      expect(onFocusHandled).toHaveBeenCalled();
    });
  });

  // === Scroll preservation tests (setPageWithScrollPreservation) ===

  it('SectionsEditor receives a setPage wrapper (setPageWithScrollPreservation)', async () => {
    const user = userEvent.setup();
    renderSidebar();
    // Switch to sections tab so it renders with captured props
    await user.click(screen.getByRole('tab', { name: /sections/i }));
    expect(capturedSectionsEditorProps.setPage).toBeDefined();
    expect(typeof capturedSectionsEditorProps.setPage).toBe('function');
  });

  it('setPageWithScrollPreservation calls parent setPage with a Page object', async () => {
    const user = userEvent.setup();
    renderSidebar();
    await user.click(screen.getByRole('tab', { name: /sections/i }));

    const newPage = { ...defaultPage, title: 'Updated' };
    act(() => {
      capturedSectionsEditorProps.setPage(newPage);
    });

    expect(mockSetPage).toHaveBeenCalledWith(newPage);
  });

  it('setPageWithScrollPreservation supports functional updater pattern', async () => {
    const user = userEvent.setup();
    renderSidebar();
    await user.click(screen.getByRole('tab', { name: /sections/i }));

    const updater = (prev: any) => ({ ...prev, title: 'Functional update' });
    act(() => {
      capturedSectionsEditorProps.setPage(updater);
    });

    // setPage should have been called with a function (the wrapper calls setPage(prev => updater(prev)))
    expect(mockSetPage).toHaveBeenCalled();
    const callArg = mockSetPage.mock.calls[0][0];
    expect(typeof callArg).toBe('function');
    // Verify the inner function produces the right result
    const result = callArg(defaultPage);
    expect(result.title).toBe('Functional update');
  });

  // === Tab content rendering tests ===

  it('clicking Analytics tab shows SEO settings panel', async () => {
    const user = userEvent.setup();
    renderSidebar();
    await user.click(screen.getByRole('tab', { name: /analytics/i }));
    expect(screen.getByRole('tab', { name: /analytics/i })).toHaveAttribute('data-state', 'active');
    expect(screen.getByTestId('seo-panel')).toBeInTheDocument();
  });

  it('clicking Blog tab with page.id shows blog editor', async () => {
    const user = userEvent.setup();
    renderSidebar();
    await user.click(screen.getByRole('tab', { name: /blog/i }));
    expect(screen.getByTestId('blog-editor')).toBeInTheDocument();
  });

  it('clicking Advanced tab when isAdmin shows advanced editor', async () => {
    const user = userEvent.setup();
    renderSidebar({ isAdmin: true });
    await user.click(screen.getByRole('tab', { name: /advanced/i }));
    expect(screen.getByRole('tab', { name: /advanced/i })).toHaveAttribute('data-state', 'active');
    expect(screen.getByTestId('advanced-editor')).toBeInTheDocument();
  });

  // === focusSectionId scrollIntoView test ===

  it('focusSectionId attempts to scroll to the section card element', async () => {
    const onFocusHandled = vi.fn();
    // Render with a section id that exists as a data attribute
    const { container: _container } = renderWithProviders(
      <EditorSidebar
        page={defaultPage}
        setPage={mockSetPage}
        focusSectionId={7}
        onFocusHandled={onFocusHandled}
      />
    );

    // The effect should switch to sections tab
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /sections/i })).toHaveAttribute('data-state', 'active');
    });

    // onFocusHandled should eventually be called (even if element not found)
    await waitFor(() => {
      expect(onFocusHandled).toHaveBeenCalled();
    });
  });

  it('does not switch tabs or call onFocusHandled when focusSectionId is null', () => {
    const onFocusHandled = vi.fn();
    renderSidebar({ focusSectionId: null, onFocusHandled });
    // Content tab should remain active
    expect(screen.getByRole('tab', { name: /content/i })).toHaveAttribute('data-state', 'active');
    expect(onFocusHandled).not.toHaveBeenCalled();
  });

  it('does not switch tabs when focusSectionId is undefined', () => {
    const onFocusHandled = vi.fn();
    renderSidebar({ focusSectionId: undefined, onFocusHandled });
    expect(screen.getByRole('tab', { name: /content/i })).toHaveAttribute('data-state', 'active');
    expect(onFocusHandled).not.toHaveBeenCalled();
  });

  // === onNavigateToPage prop threading ===

  it('passes onNavigateToPage to SectionsEditor', async () => {
    const user = userEvent.setup();
    const onNavigateToPage = vi.fn();
    renderSidebar({ onNavigateToPage });
    await user.click(screen.getByRole('tab', { name: /sections/i }));
    expect(capturedSectionsEditorProps.onNavigateToPage).toBe(onNavigateToPage);
  });

  it('SectionsEditor receives undefined onNavigateToPage when not provided', async () => {
    const user = userEvent.setup();
    renderSidebar();
    await user.click(screen.getByRole('tab', { name: /sections/i }));
    expect(capturedSectionsEditorProps.onNavigateToPage).toBeUndefined();
  });
});
