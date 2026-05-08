import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

let mockCurrentLanguage = 'en';
let mockIsDefaultLanguage = true;

vi.mock('@/contexts/EditorLanguageContext', () => ({
  useEditorLanguage: () => ({
    currentLanguage: mockCurrentLanguage,
    setCurrentLanguage: vi.fn(),
    isDefaultLanguage: mockIsDefaultLanguage,
    getTranslatedValue: vi.fn(() => undefined),
    getTranslatedSectionContent: vi.fn(() => undefined),
    updateTranslation: vi.fn((page: unknown) => page),
    updateSectionTranslation: vi.fn((page: unknown) => page),
    copyFromDefault: vi.fn((page: unknown) => page),
    hasTranslation: vi.fn(() => false),
  }),
}));

vi.mock('../../SectionBackgroundEditor', () => ({
  SectionBackgroundEditor: ({ onChange }: any) => (
    <div data-testid="section-bg-editor">
      <button onClick={() => onChange('background_color', '#FF0000')}>
        Change Background
      </button>
    </div>
  ),
}));

vi.mock('@/hooks/public/useEffectiveColors', () => ({
  useEffectiveColors: () => ({ background: '#FFFFFF' }),
}));

import { SectionContentEditor } from '../SectionContentEditor';
import type { Section } from '@/types/page';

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

describe('SectionContentEditor', () => {
  const defaultProps = {
    section: createMockSection(),
    index: 0,
    isExpanded: false,
    onToggleExpanded: vi.fn(),
    updateSection: vi.fn(),
    renderSectionEditor: (section: Section, _index: number) => (
      <div data-testid="section-editor">Section Editor for {section.label}</div>
    ),
    page: { id: 'page-1', owner_id: 'u1', title: 'Test', sections: [] } as any,
  };

  beforeEach(() => {
    mockCurrentLanguage = 'en';
    mockIsDefaultLanguage = true;
  });

  it('renders Edit Content button', () => {
    render(<SectionContentEditor {...defaultProps} />);
    expect(screen.getByText('Edit Content')).toBeInTheDocument();
  });

  it('shows section editor when expanded', () => {
    render(<SectionContentEditor {...defaultProps} isExpanded={true} />);
    expect(screen.getByTestId('section-editor')).toBeInTheDocument();
    expect(screen.getByText('Section Editor for Test Section')).toBeInTheDocument();
  });

  it('hides section editor when collapsed', () => {
    render(<SectionContentEditor {...defaultProps} isExpanded={false} />);
    expect(screen.queryByTestId('section-editor')).not.toBeInTheDocument();
  });

  it('calls onToggleExpanded when Edit Content button is clicked', async () => {
    const onToggleExpanded = vi.fn();
    render(<SectionContentEditor {...defaultProps} onToggleExpanded={onToggleExpanded} />);

    await userEvent.click(screen.getByText('Edit Content'));
    expect(onToggleExpanded).toHaveBeenCalled();
  });

  it('calls updateSection through SectionBackgroundEditor onChange', async () => {
    const updateSection = vi.fn();
    render(
      <SectionContentEditor
        {...defaultProps}
        isExpanded={true}
        updateSection={updateSection}
      />
    );

    await userEvent.click(screen.getByText('Change Background'));
    expect(updateSection).toHaveBeenCalledWith(0, 'background_color', '#FF0000');
  });

  it('shows language indicator in expanded view', () => {
    render(<SectionContentEditor {...defaultProps} isExpanded={true} />);
    expect(screen.getByText(/Editing in/)).toBeInTheDocument();
  });

  it('shows "Not translated" badge when editing non-default language without translation', () => {
    mockCurrentLanguage = 'es';
    mockIsDefaultLanguage = false;

    render(<SectionContentEditor {...defaultProps} isExpanded={true} />);

    // The badge should show "Not translated" since there's no translation for this section
    expect(screen.getByText('Not translated')).toBeInTheDocument();
  });

  it('shows "Translated" badge when editing non-default language with translation', () => {
    mockCurrentLanguage = 'es';
    mockIsDefaultLanguage = false;

    const pageWithTranslation = {
      ...defaultProps.page,
      translations: {
        es: {
          sections: {
            '1': { content: { text: '<p>Contenido</p>' } },
          },
        },
      },
    };

    render(
      <SectionContentEditor
        {...defaultProps}
        isExpanded={true}
        page={pageWithTranslation}
      />
    );

    // The badge should show "Translated" since there IS a translation for section id=1
    expect(screen.getByText('Translated')).toBeInTheDocument();
  });

  it('does not show translation badge when editing default language', () => {
    mockCurrentLanguage = 'en';
    mockIsDefaultLanguage = true;

    render(<SectionContentEditor {...defaultProps} isExpanded={true} />);

    // No badge should be shown for default language
    expect(screen.queryByText('Translated')).not.toBeInTheDocument();
    expect(screen.queryByText('Not translated')).not.toBeInTheDocument();
  });

  it('applies primary border styling for non-default language indicator', () => {
    mockCurrentLanguage = 'es';
    mockIsDefaultLanguage = false;

    render(<SectionContentEditor {...defaultProps} isExpanded={true} />);

    // The language indicator div should have the primary color class
    const indicator = screen.getByText(/Editing in/).closest('div');
    expect(indicator?.className).toContain('bg-primary/10');
    expect(indicator?.className).toContain('border-primary/20');
  });
});
