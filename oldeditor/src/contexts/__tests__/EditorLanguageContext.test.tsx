import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import React from 'react';
import { EditorLanguageProvider, useEditorLanguage } from '../EditorLanguageContext';

const _wrapper = ({ children, defaultLanguage }: { children: React.ReactNode; defaultLanguage?: string }) => (
  <EditorLanguageProvider defaultLanguage={defaultLanguage}>
    {children}
  </EditorLanguageProvider>
);
void _wrapper;

describe('EditorLanguageContext', () => {
  it('provides default language', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });
    expect(result.current.currentLanguage).toBe('en');
    expect(result.current.isDefaultLanguage).toBe(true);
  });

  it('uses custom default language', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider defaultLanguage="es">{children}</EditorLanguageProvider>,
    });
    expect(result.current.currentLanguage).toBe('es');
  });

  it('switches language', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    act(() => {
      result.current.setCurrentLanguage('fr');
    });

    expect(result.current.currentLanguage).toBe('fr');
    expect(result.current.isDefaultLanguage).toBe(false);
  });

  it('isDefaultLanguage is true for default', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider defaultLanguage="en">{children}</EditorLanguageProvider>,
    });
    expect(result.current.isDefaultLanguage).toBe(true);
  });

  it('isDefaultLanguage is false after switching', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    act(() => {
      result.current.setCurrentLanguage('de');
    });

    expect(result.current.isDefaultLanguage).toBe(false);
  });

  it('getTranslatedValue returns page field for default language', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    const page = { title: 'My Page', translations: {} } as any;
    expect(result.current.getTranslatedValue(page, 'title')).toBe('My Page');
  });

  it('getTranslatedValue returns translation for non-default language', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    act(() => {
      result.current.setCurrentLanguage('es');
    });

    const page = {
      title: 'My Page',
      translations: { es: { title: 'Mi Pagina' } },
    } as any;
    expect(result.current.getTranslatedValue(page, 'title')).toBe('Mi Pagina');
  });

  it('updateTranslation updates translation for non-default language', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    act(() => {
      result.current.setCurrentLanguage('fr');
    });

    const page = { title: 'Original', translations: {} } as any;
    const updated = result.current.updateTranslation(page, 'title', 'Titre');

    expect(updated.translations.fr.title).toBe('Titre');
    expect(updated.title).toBe('Original'); // Default unchanged
  });

  it('updateTranslation updates default field directly', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    const page = { title: 'Original', translations: {} } as any;
    const updated = result.current.updateTranslation(page, 'title', 'Updated');

    expect(updated.title).toBe('Updated');
  });

  it('hasTranslation returns true for default language', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    const page = { title: 'Test', translations: {} } as any;
    expect(result.current.hasTranslation(page, 'title')).toBe(true);
  });

  it('hasTranslation returns false for missing translation', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    act(() => {
      result.current.setCurrentLanguage('ja');
    });

    const page = { title: 'Test', translations: {} } as any;
    expect(result.current.hasTranslation(page, 'title')).toBe(false);
  });

  it('copyFromDefault copies translatable fields', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    act(() => {
      result.current.setCurrentLanguage('de');
    });

    const page = {
      title: 'Title',
      tagline: 'Tagline',
      sections: [{ id: 1, type: 'about', label: 'About', content: { text: 'Hello' } }],
      translations: {},
    } as any;

    const updated = result.current.copyFromDefault(page);
    expect(updated.translations.de).toBeDefined();
    expect(updated.translations.de.title).toBe('Title');
  });

  it('throws when used outside provider', () => {
    expect(() => {
      renderHook(() => useEditorLanguage());
    }).toThrow();
  });

  it('getTranslatedSectionContent returns section content for default language', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    const page = {
      sections: [{ id: 1, type: 'about', content: { text: 'Hello' } }],
      translations: {},
    } as any;

    expect(result.current.getTranslatedSectionContent(page, 1, 'text')).toBe('Hello');
  });

  it('getTranslatedSectionContent returns translated section content', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    act(() => {
      result.current.setCurrentLanguage('es');
    });

    const page = {
      sections: [{ id: 1, type: 'about', content: { text: 'Hello' } }],
      translations: {
        es: { sections: { 1: { text: 'Hola' } } },
      },
    } as any;

    expect(result.current.getTranslatedSectionContent(page, 1, 'text')).toBe('Hola');
  });

  it('updateSectionTranslation updates section translation', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    act(() => {
      result.current.setCurrentLanguage('fr');
    });

    const page = {
      sections: [{ id: 1, type: 'about', content: { text: 'Hello' } }],
      translations: {},
    } as any;

    const updated = result.current.updateSectionTranslation(page, 1, 'text', 'Bonjour');
    expect(updated.translations.fr.sections[1].text).toBe('Bonjour');
  });

  it('provides all expected context methods', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    expect(result.current).toHaveProperty('currentLanguage');
    expect(result.current).toHaveProperty('setCurrentLanguage');
    expect(result.current).toHaveProperty('isDefaultLanguage');
    expect(result.current).toHaveProperty('getTranslatedValue');
    expect(result.current).toHaveProperty('getTranslatedSectionContent');
    expect(result.current).toHaveProperty('updateTranslation');
    expect(result.current).toHaveProperty('updateSectionTranslation');
    expect(result.current).toHaveProperty('copyFromDefault');
    expect(result.current).toHaveProperty('hasTranslation');
  });

  // ==========================================
  // Additional coverage: getTranslatedValue fallback (line 72)
  // ==========================================
  it('getTranslatedValue falls back to default when translation field is missing', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    act(() => {
      result.current.setCurrentLanguage('fr');
    });

    const page = {
      title: 'Default Title',
      translations: { fr: { tagline: 'French Tagline' } }, // title not translated
    } as any;
    // title not in fr translations, falls back to page.title
    expect(result.current.getTranslatedValue(page, 'title')).toBe('Default Title');
  });

  it('getTranslatedValue falls back when translations object is empty', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    act(() => {
      result.current.setCurrentLanguage('de');
    });

    const page = {
      title: 'Default Title',
      translations: {},
    } as any;
    expect(result.current.getTranslatedValue(page, 'title')).toBe('Default Title');
  });

  // ==========================================
  // Additional coverage: getTranslatedSectionContent undefined section (line 84)
  // ==========================================
  it('getTranslatedSectionContent returns undefined for nonexistent section', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    const page = {
      sections: [{ id: 1, type: 'about', content: { text: 'Hello' } }],
      translations: {},
    } as any;
    expect(result.current.getTranslatedSectionContent(page, 999, 'text')).toBeUndefined();
  });

  // ==========================================
  // Additional coverage: getTranslatedSectionContent fallback for non-default (line 95)
  // ==========================================
  it('getTranslatedSectionContent falls back to default section content when translation missing', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    act(() => {
      result.current.setCurrentLanguage('de');
    });

    const page = {
      sections: [{ id: 1, type: 'about', content: { text: 'Default text' } }],
      translations: { de: {} }, // no sections key
    } as any;
    expect(result.current.getTranslatedSectionContent(page, 1, 'text')).toBe('Default text');
  });

  it('getTranslatedSectionContent falls back when section id not in section translations', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    act(() => {
      result.current.setCurrentLanguage('de');
    });

    const page = {
      sections: [{ id: 1, type: 'about', content: { text: 'Default text' } }],
      translations: { de: { sections: { 99: { text: 'Other' } } } }, // section 1 not translated
    } as any;
    expect(result.current.getTranslatedSectionContent(page, 1, 'text')).toBe('Default text');
  });

  // ==========================================
  // Additional coverage: updateSectionTranslation for default language (lines 129-132)
  // ==========================================
  it('updateSectionTranslation updates section content directly for default language', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    const page = {
      sections: [
        { id: 1, type: 'about', content: { text: 'Hello' } },
        { id: 2, type: 'gallery', content: { text: 'Gallery' } },
      ],
      translations: {},
    } as any;

    const updated = result.current.updateSectionTranslation(page, 1, 'text', 'Updated Hello');
    // Section 1 should be updated
    expect(updated.sections[0].content.text).toBe('Updated Hello');
    // Section 2 should remain unchanged
    expect(updated.sections[1].content.text).toBe('Gallery');
  });

  // ==========================================
  // Additional coverage: copyFromDefault returns page for default language (line 154)
  // ==========================================
  it('copyFromDefault returns page unchanged when on default language', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    const page = {
      title: 'Title',
      translations: {},
    } as any;

    const updated = result.current.copyFromDefault(page);
    expect(updated).toBe(page); // Same reference
  });

  // ==========================================
  // Additional coverage: copyFromDefault with sections
  // ==========================================
  it('copyFromDefault copies section content to translation', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    act(() => {
      result.current.setCurrentLanguage('fr');
    });

    const page = {
      title: 'Title',
      tagline: 'Tagline',
      sections: [
        { id: 1, type: 'about', label: 'About', content: { text: 'Hello' } },
        { id: 2, type: 'gallery', label: 'Gallery', content: { images: ['img.jpg'] } },
      ],
      translations: {},
    } as any;

    const updated = result.current.copyFromDefault(page);
    expect(updated.translations.fr.title).toBe('Title');
    expect(updated.translations.fr.tagline).toBe('Tagline');
    expect(updated.translations.fr.sections['1'].text).toBe('Hello');
    expect(updated.translations.fr.sections['2'].images).toEqual(['img.jpg']);
  });

  // ==========================================
  // Additional coverage: copyFromDefault skips undefined fields
  // ==========================================
  it('copyFromDefault skips fields that are undefined on the page', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    act(() => {
      result.current.setCurrentLanguage('fr');
    });

    const page = {
      title: 'Title',
      // tagline is undefined
      translations: {},
    } as any;

    const updated = result.current.copyFromDefault(page);
    expect(updated.translations.fr.title).toBe('Title');
    expect(updated.translations.fr.tagline).toBeUndefined();
  });

  // ==========================================
  // Additional coverage: hasTranslation returns true when translation exists
  // ==========================================
  it('hasTranslation returns true when non-default language has translation', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    act(() => {
      result.current.setCurrentLanguage('es');
    });

    const page = {
      title: 'Test',
      translations: { es: { title: 'Prueba' } },
    } as any;
    expect(result.current.hasTranslation(page, 'title')).toBe(true);
  });

  // ==========================================
  // Additional coverage: updateSectionTranslation merges with existing translations
  // ==========================================
  it('updateSectionTranslation merges with existing section translations for non-default', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    act(() => {
      result.current.setCurrentLanguage('es');
    });

    const page = {
      sections: [{ id: 1, type: 'about', content: { text: 'Hello', heading: 'Title' } }],
      translations: {
        es: {
          title: 'Titulo',
          sections: { '1': { heading: 'Titulo Seccion' } },
        },
      },
    } as any;

    const updated = result.current.updateSectionTranslation(page, 1, 'text', 'Hola');
    expect(updated.translations.es.sections['1'].text).toBe('Hola');
    expect(updated.translations.es.sections['1'].heading).toBe('Titulo Seccion');
    expect(updated.translations.es.title).toBe('Titulo');
  });

  // ==========================================
  // Additional coverage: getTranslatedSectionContent with undefined sections on page
  // ==========================================
  it('getTranslatedSectionContent returns undefined when page has no sections', () => {
    const { result } = renderHook(() => useEditorLanguage(), {
      wrapper: ({ children }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>,
    });

    const page = {
      translations: {},
    } as any;
    expect(result.current.getTranslatedSectionContent(page, 1, 'text')).toBeUndefined();
  });
});
