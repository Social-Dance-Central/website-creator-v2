import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSectionCRUD } from '../useSectionCRUD';

const mockEditorLanguage = {
  currentLanguage: 'en',
  isDefaultLanguage: true,
};

vi.mock('@/contexts/EditorLanguageContext', () => ({
  useEditorLanguage: () => mockEditorLanguage,
}));

const makePage = (sections: any[] = []) => ({
  id: 'p1',
  owner_id: 'u1',
  title: 'Test',
  sections,
});

const makeSection = (id: number, overrides: any = {}) => ({
  id,
  type: 'about',
  label: `Section ${id}`,
  show: true,
  sort_order: id - 1,
  content: {},
  ...overrides,
});

describe('useSectionCRUD', () => {
  let setPage: ReturnType<typeof vi.fn>;
  let setExpandedSections: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    setPage = vi.fn();
    setExpandedSections = vi.fn();
    vi.clearAllMocks();
  });

  const renderCRUD = (sections: any[] = []) => {
    const page = makePage(sections);
    return renderHook(() =>
      useSectionCRUD({ page, setPage, setExpandedSections })
    );
  };

  it('returns sections from page', () => {
    const sections = [makeSection(1), makeSection(2)];
    const { result } = renderCRUD(sections);
    expect(result.current.sections).toEqual(sections);
  });

  it('addSection adds a new section with default values', () => {
    const page = makePage([]);
    const { result } = renderCRUD([]);

    act(() => {
      result.current.addSection();
    });

    expect(setPage).toHaveBeenCalledTimes(1);
    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);
    expect(newPage.sections.length).toBe(1);
    expect(newPage.sections[0].type).toBe('about');
    expect(newPage.sections[0].label).toBe('New Section');
    expect(newPage.sections[0].show).toBe(true);
  });

  it('addSection sets correct sort_order', () => {
    const sections = [makeSection(1), makeSection(2)];
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.addSection();
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);
    expect(newPage.sections.length).toBe(3);
    expect(newPage.sections[2].sort_order).toBe(2);
  });

  it('removeSection removes section at index', () => {
    const sections = [makeSection(1), makeSection(2), makeSection(3)];
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.removeSection(1);
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);
    expect(newPage.sections.length).toBe(2);
    expect(newPage.sections[0].id).toBe(1);
    expect(newPage.sections[1].id).toBe(3);
  });

  it('removeSection removes section from expandedSections set', () => {
    const sections = [makeSection(1), makeSection(2)];
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.removeSection(0);
    });

    // setExpandedSections is called inside the setPage functional updater,
    // so we need to execute the updater to trigger it.
    const updater = setPage.mock.calls[0][0];
    updater(page);

    expect(setExpandedSections).toHaveBeenCalledTimes(1);
    // The setExpandedSections receives a functional updater
    const expUpdater = setExpandedSections.mock.calls[0][0];
    const initialSet = new Set([1, 2]);
    const updatedSet = expUpdater(initialSet);
    expect(updatedSet.has(1)).toBe(false);
    expect(updatedSet.has(2)).toBe(true);
  });

  it('updateSection updates a string field', () => {
    const sections = [makeSection(1)];
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.updateSection(0, 'label', 'Updated Label');
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);
    expect(newPage.sections[0].label).toBe('Updated Label');
  });

  it('updateSection updates with object of fields', () => {
    const sections = [makeSection(1)];
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.updateSection(0, { label: 'New Label', show: false });
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);
    expect(newPage.sections[0].label).toBe('New Label');
    expect(newPage.sections[0].show).toBe(false);
  });

  it('updateSection does nothing for non-existent index', () => {
    const sections = [makeSection(1)];
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.updateSection(99, 'label', 'Nothing');
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);
    // Should return the same page unchanged
    expect(newPage).toBe(page);
  });

  it('updateSectionContent updates content in default language', () => {
    const sections = [makeSection(1, { content: { text: 'old' } })];
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.updateSectionContent(0, { text: 'new content' });
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);
    expect(newPage.sections[0].content.text).toBe('new content');
  });

  it('moveSection swaps sections up', () => {
    const sections = [makeSection(1), makeSection(2), makeSection(3)];
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.moveSection(1, 'up');
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);
    expect(newPage.sections[0].id).toBe(2);
    expect(newPage.sections[1].id).toBe(1);
    expect(newPage.sections[2].id).toBe(3);
  });

  it('moveSection swaps sections down', () => {
    const sections = [makeSection(1), makeSection(2), makeSection(3)];
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.moveSection(1, 'down');
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);
    expect(newPage.sections[0].id).toBe(1);
    expect(newPage.sections[1].id).toBe(3);
    expect(newPage.sections[2].id).toBe(2);
  });

  it('moveSection does nothing when out of bounds', () => {
    const sections = [makeSection(1), makeSection(2)];
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.moveSection(0, 'up');
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);
    // Should return page unchanged
    expect(newPage).toBe(page);
  });

  it('duplicateSection creates copy with "(copy)" label', () => {
    const sections = [makeSection(1, { label: 'My Section' })];
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.duplicateSection(0);
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);
    expect(newPage.sections.length).toBe(2);
    expect(newPage.sections[1].label).toBe('My Section (copy)');
    expect(newPage.sections[1].id).not.toBe(1);
  });

  it('handleCSVImport appends imported sections', () => {
    const sections = [makeSection(1)];
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    const imported = [makeSection(10), makeSection(11)];
    act(() => {
      result.current.handleCSVImport(imported as any);
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);
    expect(newPage.sections.length).toBe(3);
    expect(newPage.sections[1].id).toBe(10);
    expect(newPage.sections[2].id).toBe(11);
  });

  it('updateSectionContent returns prev when section does not exist', () => {
    const sections = [makeSection(1)];
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.updateSectionContent(99, { text: 'nope' });
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);
    expect(newPage).toBe(page);
  });

  it('updateSectionContent saves to translations for non-default language', () => {
    // Switch to non-default language
    mockEditorLanguage.currentLanguage = 'es';
    mockEditorLanguage.isDefaultLanguage = false;

    const sections = [makeSection(1, { content: { text: 'hello' } })];
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.updateSectionContent(0, { text: 'hola' });
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);

    // Should have translations.es.sections["1"].text = 'hola'
    expect(newPage.translations).toBeDefined();
    expect(newPage.translations.es).toBeDefined();
    expect(newPage.translations.es.sections).toBeDefined();
    expect(newPage.translations.es.sections['1']).toEqual({ text: 'hola' });

    // Reset for other tests
    mockEditorLanguage.currentLanguage = 'en';
    mockEditorLanguage.isDefaultLanguage = true;
  });

  it('updateSectionContent merges with existing translations for non-default language', () => {
    mockEditorLanguage.currentLanguage = 'es';
    mockEditorLanguage.isDefaultLanguage = false;

    const sections = [makeSection(1, { content: { text: 'hello', title: 'Title' } })];
    const page = {
      ...makePage(sections),
      translations: {
        es: {
          sections: {
            '1': { title: 'Titulo' },
          },
        },
      },
    };
    const { result } = renderHook(() =>
      useSectionCRUD({ page, setPage, setExpandedSections })
    );

    act(() => {
      result.current.updateSectionContent(0, { text: 'hola' });
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);

    expect(newPage.translations.es.sections['1']).toEqual({ title: 'Titulo', text: 'hola' });

    mockEditorLanguage.currentLanguage = 'en';
    mockEditorLanguage.isDefaultLanguage = true;
  });

  it('duplicateSection returns prev when section does not exist', () => {
    const sections = [makeSection(1)];
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.duplicateSection(99);
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);
    expect(newPage).toBe(page);
  });

  // Branch coverage: addSection with prev.sections undefined (|| [] fallback)
  it('addSection handles page with undefined sections', () => {
    const { result } = renderCRUD([]);

    act(() => {
      result.current.addSection();
    });

    const updater = setPage.mock.calls[0][0];
    const pageWithoutSections = { id: 'p1', owner_id: 'u1', title: 'Test' };
    const newPage = updater(pageWithoutSections);
    expect(newPage.sections.length).toBe(1);
    expect(newPage.sections[0].sort_order).toBe(0);
  });

  // Branch coverage: handleCSVImport with prev.sections undefined (|| [] fallback)
  it('handleCSVImport handles page with undefined sections', () => {
    const { result } = renderCRUD([]);

    const imported = [makeSection(10)];
    act(() => {
      result.current.handleCSVImport(imported as any);
    });

    const updater = setPage.mock.calls[0][0];
    const pageWithoutSections = { id: 'p1', owner_id: 'u1', title: 'Test' };
    const newPage = updater(pageWithoutSections);
    expect(newPage.sections.length).toBe(1);
  });

  // Branch coverage: updateSection with prev.sections undefined (|| [] fallback)
  it('updateSection handles page with undefined sections', () => {
    const { result } = renderCRUD([makeSection(1)]);

    act(() => {
      result.current.updateSection(0, 'label', 'Updated');
    });

    const updater = setPage.mock.calls[0][0];
    const pageWithoutSections = { id: 'p1', owner_id: 'u1', title: 'Test' };
    const newPage = updater(pageWithoutSections);
    // With no sections, index 0 doesn't exist, returns prev unchanged
    expect(newPage).toBe(pageWithoutSections);
  });

  // Branch coverage: page?.sections || [] on line 21 (when page is null/undefined-like)
  it('returns empty array when page has no sections property', () => {
    const page = { id: 'p1', owner_id: 'u1', title: 'Test' } as any;
    const { result } = renderHook(() =>
      useSectionCRUD({ page, setPage, setExpandedSections })
    );
    expect(result.current.sections).toEqual([]);
  });

  // Branch coverage: removeSection when sectionToRemove is falsy (out-of-bounds index)
  it('removeSection handles out-of-bounds index without calling setExpandedSections', () => {
    const sections = [makeSection(1)];
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.removeSection(99);
    });

    const updater = setPage.mock.calls[0][0];
    updater(page);

    // setExpandedSections should NOT be called since sectionToRemove is undefined
    expect(setExpandedSections).not.toHaveBeenCalled();
  });

  // Branch coverage: removeSection with prev.sections undefined (|| [] fallback)
  it('removeSection handles page with undefined sections', () => {
    const sections = [makeSection(1)];
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.removeSection(0);
    });

    const updater = setPage.mock.calls[0][0];
    const pageWithoutSections = { id: 'p1', owner_id: 'u1', title: 'Test' };
    const newPage = updater(pageWithoutSections);
    // Should use [] fallback and return empty sections
    expect(newPage.sections).toEqual([]);
  });

  // Branch coverage: moveSection with prev.sections undefined (|| [] fallback)
  it('moveSection handles page with undefined sections', () => {
    const sections = [makeSection(1)];
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.moveSection(0, 'up');
    });

    const updater = setPage.mock.calls[0][0];
    const pageWithoutSections = { id: 'p1', owner_id: 'u1', title: 'Test' };
    const newPage = updater(pageWithoutSections);
    // With empty sections, toIndex=-1 is out of bounds, so returns prev unchanged
    expect(newPage).toBe(pageWithoutSections);
  });

  // Branch coverage: moveSection last item down (out of bounds)
  it('moveSection does nothing when moving last item down', () => {
    const sections = [makeSection(1), makeSection(2)];
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.moveSection(1, 'down');
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);
    expect(newPage).toBe(page);
  });

  // Branch coverage: updateSectionContent with prev.sections undefined (|| [] fallback)
  it('updateSectionContent handles page with undefined sections', () => {
    const sections = [makeSection(1)];
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.updateSectionContent(0, { text: 'test' });
    });

    const updater = setPage.mock.calls[0][0];
    const pageWithoutSections = { id: 'p1', owner_id: 'u1', title: 'Test' };
    const newPage = updater(pageWithoutSections);
    // With empty sections, section is undefined, returns prev unchanged
    expect(newPage).toBe(pageWithoutSections);
  });

  // Branch coverage: updateSection saves translatable field ("label") to translations for non-default language
  it('updateSection saves translatable string field to translations for non-default language', () => {
    mockEditorLanguage.currentLanguage = 'es';
    mockEditorLanguage.isDefaultLanguage = false;

    const sections = [makeSection(1)];
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.updateSection(0, 'label', 'Etiqueta');
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);

    expect(newPage.translations).toBeDefined();
    expect(newPage.translations.es.sections['1']).toEqual({ label: 'Etiqueta' });
    // sections array should remain unchanged
    expect(newPage.sections).toEqual(sections);

    mockEditorLanguage.currentLanguage = 'en';
    mockEditorLanguage.isDefaultLanguage = true;
  });

  // Branch coverage: updateSection saves "description" translatable field for non-default language
  it('updateSection saves description to translations for non-default language', () => {
    mockEditorLanguage.currentLanguage = 'fr';
    mockEditorLanguage.isDefaultLanguage = false;

    const sections = [makeSection(1)];
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.updateSection(0, 'description', 'Une description');
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);

    expect(newPage.translations.fr.sections['1']).toEqual({ description: 'Une description' });

    mockEditorLanguage.currentLanguage = 'en';
    mockEditorLanguage.isDefaultLanguage = true;
  });

  // Branch coverage: updateSection merges with existing translations for non-default language
  it('updateSection merges translatable field with existing translations', () => {
    mockEditorLanguage.currentLanguage = 'es';
    mockEditorLanguage.isDefaultLanguage = false;

    const sections = [makeSection(1)];
    const page = {
      ...makePage(sections),
      translations: {
        es: {
          sections: {
            '1': { description: 'Descripcion existente' },
          },
        },
      },
    };
    const { result } = renderHook(() =>
      useSectionCRUD({ page, setPage, setExpandedSections })
    );

    act(() => {
      result.current.updateSection(0, 'label', 'Etiqueta nueva');
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);

    // Should merge: existing description + new label
    expect(newPage.translations.es.sections['1']).toEqual({
      description: 'Descripcion existente',
      label: 'Etiqueta nueva',
    });

    mockEditorLanguage.currentLanguage = 'en';
    mockEditorLanguage.isDefaultLanguage = true;
  });

  // Branch coverage: updateSection with non-translatable field in non-default language updates section directly
  it('updateSection updates non-translatable field directly even in non-default language', () => {
    mockEditorLanguage.currentLanguage = 'es';
    mockEditorLanguage.isDefaultLanguage = false;

    const sections = [makeSection(1)];
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.updateSection(0, 'show', false);
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);

    // "show" is not translatable, so it should update the section directly
    expect(newPage.sections[0].show).toBe(false);
    // translations should not be created
    expect(newPage.translations).toBeUndefined();

    mockEditorLanguage.currentLanguage = 'en';
    mockEditorLanguage.isDefaultLanguage = true;
  });

  // Branch coverage: updateSection with object updates in non-default language updates section directly
  it('updateSection with object updates section directly in non-default language', () => {
    mockEditorLanguage.currentLanguage = 'es';
    mockEditorLanguage.isDefaultLanguage = false;

    const sections = [makeSection(1)];
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.updateSection(0, { show: false, type: 'gallery' });
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);

    // Object updates bypass translation even in non-default language
    expect(newPage.sections[0].show).toBe(false);
    expect(newPage.sections[0].type).toBe('gallery');

    mockEditorLanguage.currentLanguage = 'en';
    mockEditorLanguage.isDefaultLanguage = true;
  });

  // Branch coverage: updateSection translation path when prev.translations is undefined
  it('updateSection creates translations object from scratch for non-default language', () => {
    mockEditorLanguage.currentLanguage = 'de';
    mockEditorLanguage.isDefaultLanguage = false;

    const sections = [makeSection(42)];
    // Page with no translations property at all
    const page = makePage(sections);
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.updateSection(0, 'label', 'Abschnitt');
    });

    const updater = setPage.mock.calls[0][0];
    const newPage = updater(page);

    expect(newPage.translations).toBeDefined();
    expect(newPage.translations.de).toBeDefined();
    expect(newPage.translations.de.sections).toBeDefined();
    expect(newPage.translations.de.sections['42']).toEqual({ label: 'Abschnitt' });

    mockEditorLanguage.currentLanguage = 'en';
    mockEditorLanguage.isDefaultLanguage = true;
  });

  // Branch coverage: duplicateSection with prev.sections undefined (|| [] fallback)
  it('duplicateSection handles page with undefined sections', () => {
    const sections = [makeSection(1)];
    const { result } = renderCRUD(sections);

    act(() => {
      result.current.duplicateSection(0);
    });

    const updater = setPage.mock.calls[0][0];
    const pageWithoutSections = { id: 'p1', owner_id: 'u1', title: 'Test' };
    const newPage = updater(pageWithoutSections);
    // With empty sections, sectionToDuplicate is undefined, returns prev unchanged
    expect(newPage).toBe(pageWithoutSections);
  });
});
