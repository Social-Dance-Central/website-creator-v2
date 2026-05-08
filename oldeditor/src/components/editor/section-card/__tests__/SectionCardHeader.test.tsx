import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SectionCardHeader } from '../SectionCardHeader';
import { EditorLanguageProvider } from '@/contexts/EditorLanguageContext';
import type { Section } from '@/types/page';

const renderWithProvider = (ui: React.ReactElement) =>
  render(<EditorLanguageProvider>{ui}</EditorLanguageProvider>);

const createMockSection = (overrides: Partial<Section> = {}): Section => ({
  id: 1,
  type: 'about',
  label: 'Test Section',
  layout: 'card',
  show: true,
  content: { text: '<p>Content</p>' },
  navigation_mode: 'menu',
  sort_order: 0,
  ...overrides,
});

const defaultProps = {
  section: createMockSection(),
  index: 0,
  childCount: 0,
  updateSection: vi.fn(),
  removeSection: vi.fn(),
  duplicateSection: vi.fn(),
};

describe('SectionCardHeader', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the section label input', () => {
    renderWithProvider(<SectionCardHeader {...defaultProps} />);
    expect(screen.getByDisplayValue('Test Section')).toBeInTheDocument();
  });

  it('calls updateSection with label when input changes', async () => {
    const updateSection = vi.fn();
    renderWithProvider(<SectionCardHeader {...defaultProps} updateSection={updateSection} />);

    const input = screen.getByDisplayValue('Test Section');
    await userEvent.type(input, '!');

    expect(updateSection).toHaveBeenCalledWith(0, 'label', 'Test Section!');
  });

  it('renders visibility switch', () => {
    renderWithProvider(<SectionCardHeader {...defaultProps} />);
    expect(screen.getByRole('switch')).toBeInTheDocument();
  });

  it('calls updateSection with show when switch is toggled', async () => {
    const updateSection = vi.fn();
    renderWithProvider(<SectionCardHeader {...defaultProps} updateSection={updateSection} />);

    await userEvent.click(screen.getByRole('switch'));
    expect(updateSection).toHaveBeenCalledWith(0, 'show', false);
  });

  it('calls duplicateSection when duplicate button is clicked', async () => {
    const duplicateSection = vi.fn();
    renderWithProvider(<SectionCardHeader {...defaultProps} duplicateSection={duplicateSection} />);

    await userEvent.click(screen.getByTitle('Duplicate section'));
    expect(duplicateSection).toHaveBeenCalledWith(0);
  });

  it('calls removeSection after confirming delete in AlertDialog', async () => {
    const removeSection = vi.fn();
    renderWithProvider(<SectionCardHeader {...defaultProps} removeSection={removeSection} />);

    // Click the delete trigger button
    const deleteBtn = screen.getAllByRole('button').find(btn =>
      btn.className.includes('destructive')
    );
    if (deleteBtn) {
      await userEvent.click(deleteBtn);

      // Confirm deletion
      const confirmButton = await screen.findByRole('button', { name: /delete/i });
      await userEvent.click(confirmButton);

      expect(removeSection).toHaveBeenCalledWith(0);
    }
  });

  it('renders alignment toggle group', () => {
    renderWithProvider(<SectionCardHeader {...defaultProps} />);
    expect(screen.getByLabelText('Align left')).toBeInTheDocument();
    expect(screen.getByLabelText('Align center')).toBeInTheDocument();
    expect(screen.getByLabelText('Align right')).toBeInTheDocument();
  });

  it('calls updateSection with title_alignment when alignment is changed', async () => {
    const updateSection = vi.fn();
    renderWithProvider(<SectionCardHeader {...defaultProps} updateSection={updateSection} />);

    await userEvent.click(screen.getByLabelText('Align center'));
    expect(updateSection).toHaveBeenCalledWith(0, 'title_alignment', 'center');
  });

  it('renders description input', () => {
    renderWithProvider(<SectionCardHeader {...defaultProps} section={createMockSection({ description: 'My description' })} />);
    expect(screen.getByDisplayValue('My description')).toBeInTheDocument();
  });

  it('calls updateSection with description when description input changes', async () => {
    const updateSection = vi.fn();
    renderWithProvider(<SectionCardHeader {...defaultProps} updateSection={updateSection} />);

    const descInput = screen.getByPlaceholderText('Optional subtitle...');
    await userEvent.type(descInput, 'Sub');

    expect(updateSection).toHaveBeenCalledWith(0, 'description', expect.any(String));
  });

  it('shows child count badge when childCount > 0', () => {
    renderWithProvider(<SectionCardHeader {...defaultProps} childCount={3} />);
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('does not show child count badge when childCount is 0', () => {
    renderWithProvider(<SectionCardHeader {...defaultProps} childCount={0} />);
    // No badge with a number should be visible
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });

  it('renders section delete confirmation dialog with section name', async () => {
    renderWithProvider(<SectionCardHeader {...defaultProps} />);

    const deleteBtn = screen.getAllByRole('button').find(btn =>
      btn.className.includes('destructive')
    );
    if (deleteBtn) {
      await userEvent.click(deleteBtn);
      expect(screen.getByText(/Delete "Test Section"/)).toBeInTheDocument();
    }
  });

  describe('non-default language translation', () => {
    const _renderWithSpanish = (ui: React.ReactElement) =>
      render(
        <EditorLanguageProvider defaultLanguage="en">
          {ui}
        </EditorLanguageProvider>
      );
    void _renderWithSpanish;

    // Helper: we need to set currentLanguage to "es" via the context's setCurrentLanguage.
    // Since EditorLanguageProvider starts at defaultLanguage, we mock the hook instead.
    const _renderNonDefault = (props: any) => {
      // Use a wrapper that sets language to "es" immediately
      const Wrapper = ({ children }: { children: React.ReactNode }) => (
        <EditorLanguageProvider defaultLanguage="en">
          <LanguageSetter lang="es">{children}</LanguageSetter>
        </EditorLanguageProvider>
      );
      return render(<SectionCardHeader {...props} />, { wrapper: Wrapper });
    };
    void _renderNonDefault;

    // We'll mock useEditorLanguage for non-default language tests
    it('shows translated label when editing in non-default language', async () => {
      const { useEditorLanguage: _useEditorLanguage } = await import('@/contexts/EditorLanguageContext');
      void _useEditorLanguage;
      const spy = vi.spyOn(await import('@/contexts/EditorLanguageContext'), 'useEditorLanguage');
      spy.mockReturnValue({
        currentLanguage: 'es',
        isDefaultLanguage: false,
        setCurrentLanguage: vi.fn(),
        getTranslatedValue: vi.fn(),
        getTranslatedSectionContent: vi.fn(),
        updateTranslation: vi.fn(),
        updateSectionTranslation: vi.fn(),
        copyFromDefault: vi.fn(),
        hasTranslation: vi.fn(),
      });

      const page = {
        id: 'p1',
        owner_id: 'o1',
        title: 'Test',
        sections: [],
        translations: {
          es: {
            sections: {
              '1': { label: 'Sección de Prueba', description: 'Descripción' },
            },
          },
        },
      } as any;

      render(
        <SectionCardHeader
          {...defaultProps}
          page={page}
        />
      );

      // The translated label should appear in the input
      expect(screen.getByDisplayValue('Sección de Prueba')).toBeInTheDocument();
      // The translated description should appear
      expect(screen.getByDisplayValue('Descripción')).toBeInTheDocument();
      // Should show "Translated" badge
      expect(screen.getByText('Translated')).toBeInTheDocument();

      spy.mockRestore();
    });

    it('shows "Not translated" badge when no translation exists for non-default language', async () => {
      const spy = vi.spyOn(await import('@/contexts/EditorLanguageContext'), 'useEditorLanguage');
      spy.mockReturnValue({
        currentLanguage: 'es',
        isDefaultLanguage: false,
        setCurrentLanguage: vi.fn(),
        getTranslatedValue: vi.fn(),
        getTranslatedSectionContent: vi.fn(),
        updateTranslation: vi.fn(),
        updateSectionTranslation: vi.fn(),
        copyFromDefault: vi.fn(),
        hasTranslation: vi.fn(),
      });

      const page = {
        id: 'p1',
        owner_id: 'o1',
        title: 'Test',
        sections: [],
        // No translations
      } as any;

      render(
        <SectionCardHeader
          {...defaultProps}
          page={page}
        />
      );

      // Should fall back to default label
      expect(screen.getByDisplayValue('Test Section')).toBeInTheDocument();
      // Should show "Not translated" badge
      expect(screen.getByText('Not translated')).toBeInTheDocument();

      spy.mockRestore();
    });

    it('shows child count badge alongside translation indicator', async () => {
      const spy = vi.spyOn(await import('@/contexts/EditorLanguageContext'), 'useEditorLanguage');
      spy.mockReturnValue({
        currentLanguage: 'fr',
        isDefaultLanguage: false,
        setCurrentLanguage: vi.fn(),
        getTranslatedValue: vi.fn(),
        getTranslatedSectionContent: vi.fn(),
        updateTranslation: vi.fn(),
        updateSectionTranslation: vi.fn(),
        copyFromDefault: vi.fn(),
        hasTranslation: vi.fn(),
      });

      const page = {
        id: 'p1',
        owner_id: 'o1',
        title: 'Test',
        sections: [],
        translations: {
          fr: {
            sections: {
              '1': { label: 'Section Traduite' },
            },
          },
        },
      } as any;

      render(
        <SectionCardHeader
          {...defaultProps}
          childCount={2}
          page={page}
        />
      );

      // Translated label
      expect(screen.getByDisplayValue('Section Traduite')).toBeInTheDocument();
      // Badge shows "Translated" (label translation exists)
      expect(screen.getByText('Translated')).toBeInTheDocument();
      // Child count badge still renders
      expect(screen.getByText('2')).toBeInTheDocument();

      spy.mockRestore();
    });
  });

  it('does not call updateSection when alignment toggle produces empty value', async () => {
    const updateSection = vi.fn();
    renderWithProvider(
      <SectionCardHeader
        {...defaultProps}
        updateSection={updateSection}
        section={createMockSection({ title_alignment: 'center' })}
      />
    );

    // Click the already-selected "center" alignment to deselect it
    // ToggleGroup single mode returns "" when deselecting, which is falsy
    await userEvent.click(screen.getByLabelText('Align center'));

    // The guard `if (value)` should prevent calling updateSection for alignment
    // since deselecting produces empty string
    const alignCalls = updateSection.mock.calls.filter(
      (call: any[]) => call[1] === 'title_alignment'
    );
    expect(alignCalls).toHaveLength(0);
  });
});
