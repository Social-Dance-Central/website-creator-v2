import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Mutable mock return value that tests can override
const mockAddSection = vi.fn();
const mockCRUDReturn = {
  sections: [] as any[],
  addSection: mockAddSection,
  handleCSVImport: vi.fn(),
  updateSection: vi.fn(),
  removeSection: vi.fn(),
  updateSectionContent: vi.fn(),
  moveSection: vi.fn(),
  duplicateSection: vi.fn(),
};

// Mock dependencies before importing the component

vi.mock('@/contexts/EditorLanguageContext', () => ({
  useEditorLanguage: () => ({
    currentLanguage: 'en',
    isDefaultLanguage: true,
  }),
}));

vi.mock('../../../SectionImport', () => ({
  SectionImport: ({ open, format }: any) => (
    <div data-testid="section-import" data-open={String(!!open)} data-format={format || ''} />
  ),
}));

vi.mock('../../../section-card', () => ({
  SortableSectionCard: ({ section, isExpanded, onToggleExpanded }: any) => (
    <div data-testid={`section-card-${section.id}`}>
      {section.label}
      <span data-testid={`expanded-${section.id}`}>{String(isExpanded)}</span>
      <button data-testid={`toggle-expand-${section.id}`} onClick={onToggleExpanded}>Toggle</button>
    </div>
  ),
}));

vi.mock('../SectionToolbar', () => ({
  SectionToolbar: ({ onAddSection, filteredCount, onPageFilterChange, pageFilter, allExpanded, onToggleExpandAll, pageOptions, onOpenImport }: any) => (
    <div data-testid="section-toolbar">
      <button onClick={onAddSection} data-testid="add-section-btn">Add</button>
      <span data-testid="filtered-count">{filteredCount}</span>
      <span data-testid="page-filter">{pageFilter}</span>
      <span data-testid="all-expanded">{String(allExpanded)}</span>
      <span data-testid="page-options-count">{pageOptions?.length ?? 0}</span>
      <button onClick={() => onPageFilterChange('main')} data-testid="filter-main-btn">Filter Main</button>
      <button onClick={() => onPageFilterChange('about')} data-testid="filter-about-btn">Filter About</button>
      <button onClick={() => onPageFilterChange('nonexistent')} data-testid="filter-nonexistent-btn">Filter Nonexistent</button>
      <button onClick={() => onPageFilterChange('all')} data-testid="filter-all-btn">Filter All</button>
      <button onClick={onToggleExpandAll} data-testid="toggle-expand-all-btn">Toggle Expand All</button>
      <button onClick={() => onOpenImport?.('csv')} data-testid="import-csv-btn">Import CSV</button>
      <button onClick={() => onOpenImport?.('json')} data-testid="import-json-btn">Import JSON</button>
    </div>
  ),
}));

vi.mock('../SectionEditorRenderer', () => ({
  renderSectionEditor: () => <div data-testid="section-editor" />,
}));

vi.mock('@/components/ui/error-boundary', () => ({
  ErrorBoundary: ({ children }: any) => <div>{children}</div>,
}));

vi.mock('../useSectionCRUD', () => ({
  useSectionCRUD: () => mockCRUDReturn,
}));

vi.mock('../useSectionDragDrop', () => ({
  useSectionDragDrop: () => ({
    activeId: null,
    sensors: [],
    handleDragStart: vi.fn(),
    handleDragEnd: vi.fn(),
  }),
}));

vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children }: any) => <div>{children}</div>,
  closestCenter: vi.fn(),
  useSensor: vi.fn(),
  useSensors: vi.fn(() => []),
  PointerSensor: vi.fn(),
}));

vi.mock('@dnd-kit/sortable', () => ({
  SortableContext: ({ children }: any) => <div>{children}</div>,
  verticalListSortingStrategy: {},
}));

import { SectionsEditor } from '../index';
import type { Page } from '@/types/page';

const mockPage: Page = {
  id: 'test-page-id',
  owner_id: 'test-owner',
  title: 'Test Page',
  sections: [],
};

const mockSetPage = vi.fn();

const defaultProps = {
  page: mockPage,
  setPage: mockSetPage,
  onExpandedSectionChange: vi.fn(),
};

describe('SectionsEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset to default empty sections
    mockCRUDReturn.sections = [];
    mockCRUDReturn.addSection = mockAddSection;
  });

  it('renders SectionToolbar', () => {
    render(<SectionsEditor {...defaultProps} />);
    expect(screen.getByTestId('section-toolbar')).toBeInTheDocument();
  });

  it('shows "No sections yet" when sections is empty', () => {
    render(<SectionsEditor {...defaultProps} />);
    expect(screen.getByText('No sections yet')).toBeInTheDocument();
  });

  it('shows "Create Your First Section" button when empty', () => {
    render(<SectionsEditor {...defaultProps} />);
    expect(screen.getByText('Create Your First Section')).toBeInTheDocument();
  });

  it('renders section cards when sections exist', () => {
    mockCRUDReturn.sections = [
      { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {} },
      { id: 2, type: 'gallery', label: 'Gallery', show: true, sort_order: 1, layout: 'card', content: {} },
    ];

    render(<SectionsEditor {...defaultProps} />);
    expect(screen.getByTestId('section-card-1')).toBeInTheDocument();
    expect(screen.getByTestId('section-card-2')).toBeInTheDocument();
    expect(screen.getByText('About')).toBeInTheDocument();
    expect(screen.getByText('Gallery')).toBeInTheDocument();
  });

  it('renders correct number of section cards', () => {
    mockCRUDReturn.sections = [
      { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {} },
      { id: 2, type: 'gallery', label: 'Gallery', show: true, sort_order: 1, layout: 'card', content: {} },
      { id: 3, type: 'form', label: 'Contact', show: true, sort_order: 2, layout: 'card', content: {} },
    ];

    render(<SectionsEditor {...defaultProps} />);
    expect(screen.getByTestId('section-card-1')).toBeInTheDocument();
    expect(screen.getByTestId('section-card-2')).toBeInTheDocument();
    expect(screen.getByTestId('section-card-3')).toBeInTheDocument();
    // No sections yet message should NOT appear
    expect(screen.queryByText('No sections yet')).not.toBeInTheDocument();
  });

  it('shows filtered count in toolbar', () => {
    mockCRUDReturn.sections = [
      { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {} },
      { id: 2, type: 'gallery', label: 'Gallery', show: true, sort_order: 1, layout: 'card', content: {} },
    ];

    render(<SectionsEditor {...defaultProps} />);
    // Default filter is "all", so filteredCount === sections.length === 2
    expect(screen.getByTestId('filtered-count')).toHaveTextContent('2');
  });

  it('renders with page filter "all" by default', () => {
    mockCRUDReturn.sections = [
      { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {} },
      { id: 2, type: 'gallery', label: 'Gallery', show: true, sort_order: 1, layout: 'card', content: {} },
    ];

    render(<SectionsEditor {...defaultProps} />);
    // With "all" filter, all sections are shown
    const filteredCount = screen.getByTestId('filtered-count');
    expect(filteredCount).toHaveTextContent('2');
    // Both sections should be rendered
    expect(screen.getByTestId('section-card-1')).toBeInTheDocument();
    expect(screen.getByTestId('section-card-2')).toBeInTheDocument();
  });

  it('shows "No sections match this filter" message does not appear with default "all" filter', () => {
    mockCRUDReturn.sections = [
      { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {} },
    ];

    render(<SectionsEditor {...defaultProps} />);
    // With "all" filter and sections present, this message should not appear
    expect(screen.queryByText('No sections match this filter')).not.toBeInTheDocument();
  });

  it('renders SectionImport component', () => {
    render(<SectionsEditor {...defaultProps} />);
    expect(screen.getByTestId('section-import')).toBeInTheDocument();
  });

  it('passes onAddSection to toolbar and it can be called', async () => {
    const testAddSection = vi.fn();
    mockCRUDReturn.addSection = testAddSection;

    render(<SectionsEditor {...defaultProps} />);
    const addButton = screen.getByTestId('add-section-btn');
    await userEvent.click(addButton);
    expect(testAddSection).toHaveBeenCalledTimes(1);
  });

  describe('page filtering', () => {
    it('filters to only "main" navigation_mode sections when filter is "main"', async () => {
      mockCRUDReturn.sections = [
        { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {}, navigation_mode: 'menu' },
        { id: 2, type: 'gallery', label: 'Gallery', show: true, sort_order: 1, layout: 'card', content: {}, navigation_mode: 'page', page_slug: 'gallery-page' },
        { id: 3, type: 'form', label: 'Contact', show: true, sort_order: 2, layout: 'card', content: {}, navigation_mode: 'submenu' },
      ];

      render(<SectionsEditor {...defaultProps} />);
      // Initially all 3 are shown
      expect(screen.getByTestId('filtered-count')).toHaveTextContent('3');

      // Click filter to main
      await userEvent.click(screen.getByTestId('filter-main-btn'));

      // Only menu and submenu sections should be shown (id 1 and 3)
      expect(screen.getByTestId('filtered-count')).toHaveTextContent('2');
      expect(screen.getByTestId('section-card-1')).toBeInTheDocument();
      expect(screen.queryByTestId('section-card-2')).not.toBeInTheDocument();
      expect(screen.getByTestId('section-card-3')).toBeInTheDocument();
    });

    it('filters by specific page slug showing page section and its hidden children', async () => {
      mockCRUDReturn.sections = [
        { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {}, navigation_mode: 'menu' },
        { id: 2, type: 'gallery', label: 'Gallery Page', show: true, sort_order: 1, layout: 'card', content: {}, navigation_mode: 'page', page_slug: 'about' },
        { id: 3, type: 'form', label: 'Hidden Child', show: true, sort_order: 2, layout: 'card', content: {}, navigation_mode: 'hidden', hidden_location: 'parent', hidden_parent_id: 2 },
      ];

      render(<SectionsEditor {...defaultProps} />);

      // Click filter to 'about' page slug
      await userEvent.click(screen.getByTestId('filter-about-btn'));

      // Should show the page section (id 2) and its hidden child (id 3)
      expect(screen.queryByTestId('section-card-1')).not.toBeInTheDocument();
      expect(screen.getByTestId('section-card-2')).toBeInTheDocument();
      expect(screen.getByTestId('section-card-3')).toBeInTheDocument();
      expect(screen.getByTestId('filtered-count')).toHaveTextContent('2');
    });

    it('shows "No sections match this filter" when filter matches no sections', async () => {
      // Only page-type sections — filtering to "main" should yield 0
      mockCRUDReturn.sections = [
        { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {}, navigation_mode: 'page', page_slug: 'about-page' },
      ];

      render(<SectionsEditor {...defaultProps} />);

      // Filter to main — page sections don't appear under main filter
      await userEvent.click(screen.getByTestId('filter-main-btn'));

      expect(screen.getByText('No sections match this filter')).toBeInTheDocument();
      expect(screen.getByTestId('filtered-count')).toHaveTextContent('0');
    });

    it('derives pageOptions from sections with navigation_mode "page"', () => {
      mockCRUDReturn.sections = [
        { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {}, navigation_mode: 'menu' },
        { id: 2, type: 'gallery', label: 'Gallery Page', show: true, sort_order: 1, layout: 'card', content: {}, navigation_mode: 'page', page_slug: 'gallery' },
        { id: 3, type: 'pricing', label: 'Pricing Page', show: true, sort_order: 2, layout: 'card', content: {}, navigation_mode: 'page', page_slug: 'pricing' },
      ];

      render(<SectionsEditor {...defaultProps} />);

      // pageOptions should have 2 entries (sections 2 and 3)
      expect(screen.getByTestId('page-options-count')).toHaveTextContent('2');
    });

    it('includes hidden+page sections in pageOptions', () => {
      mockCRUDReturn.sections = [
        { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {}, navigation_mode: 'menu' },
        { id: 2, type: 'gallery', label: 'Gallery Page', show: true, sort_order: 1, layout: 'card', content: {}, navigation_mode: 'page', page_slug: 'gallery' },
        { id: 3, type: 'form', label: 'Secret Form', show: true, sort_order: 2, layout: 'card', content: {}, navigation_mode: 'hidden', hidden_location: 'page', page_slug: 'secret-form' },
      ];

      render(<SectionsEditor {...defaultProps} />);

      // pageOptions should have 2 entries: the page section and the hidden+page section
      expect(screen.getByTestId('page-options-count')).toHaveTextContent('2');
    });

    it('filters hidden+page sections by their page_slug', async () => {
      mockCRUDReturn.sections = [
        { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {}, navigation_mode: 'menu' },
        { id: 2, type: 'gallery', label: 'Gallery Page', show: true, sort_order: 1, layout: 'card', content: {}, navigation_mode: 'page', page_slug: 'about' },
        { id: 3, type: 'form', label: 'Hidden Secret', show: true, sort_order: 2, layout: 'card', content: {}, navigation_mode: 'hidden', hidden_location: 'page', page_slug: 'about' },
      ];

      render(<SectionsEditor {...defaultProps} />);

      // Filter to "about" page slug
      await userEvent.click(screen.getByTestId('filter-about-btn'));

      // Should show the page section (id 2) and the hidden+page section with same slug (id 3)
      expect(screen.queryByTestId('section-card-1')).not.toBeInTheDocument();
      expect(screen.getByTestId('section-card-2')).toBeInTheDocument();
      expect(screen.getByTestId('section-card-3')).toBeInTheDocument();
      expect(screen.getByTestId('filtered-count')).toHaveTextContent('2');
    });

    it('includes hidden sections on main when hidden_location is "main"', async () => {
      mockCRUDReturn.sections = [
        { id: 1, type: 'about', label: 'Menu Section', show: true, sort_order: 0, layout: 'card', content: {}, navigation_mode: 'menu' },
        { id: 2, type: 'form', label: 'Hidden Main', show: true, sort_order: 1, layout: 'card', content: {}, navigation_mode: 'hidden', hidden_location: 'main' },
        { id: 3, type: 'form', label: 'Hidden No Location', show: true, sort_order: 2, layout: 'card', content: {}, navigation_mode: 'hidden' },
      ];

      render(<SectionsEditor {...defaultProps} />);

      await userEvent.click(screen.getByTestId('filter-main-btn'));

      // Menu section (id 1), hidden with main location (id 2), hidden with no location (id 3) should all show
      expect(screen.getByTestId('section-card-1')).toBeInTheDocument();
      expect(screen.getByTestId('section-card-2')).toBeInTheDocument();
      expect(screen.getByTestId('section-card-3')).toBeInTheDocument();
      expect(screen.getByTestId('filtered-count')).toHaveTextContent('3');
    });
  });

  describe('expand/collapse sections', () => {
    it('toggles individual section expanded state', async () => {
      mockCRUDReturn.sections = [
        { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {} },
      ];

      render(<SectionsEditor {...defaultProps} />);

      // Initially collapsed
      expect(screen.getByTestId('expanded-1')).toHaveTextContent('false');

      // Click toggle
      await userEvent.click(screen.getByTestId('toggle-expand-1'));

      // Should be expanded
      expect(screen.getByTestId('expanded-1')).toHaveTextContent('true');
    });

    it('calls onExpandedSectionChange when toggling a section', async () => {
      const onExpandedSectionChange = vi.fn();
      mockCRUDReturn.sections = [
        { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {} },
      ];

      render(<SectionsEditor {...defaultProps} onExpandedSectionChange={onExpandedSectionChange} />);

      // Expand section 1
      await userEvent.click(screen.getByTestId('toggle-expand-1'));
      expect(onExpandedSectionChange).toHaveBeenCalledWith(1);

      // Collapse section 1
      await userEvent.click(screen.getByTestId('toggle-expand-1'));
      expect(onExpandedSectionChange).toHaveBeenCalledWith(null);
    });

    it('expand all sets all filtered sections to expanded', async () => {
      mockCRUDReturn.sections = [
        { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {} },
        { id: 2, type: 'gallery', label: 'Gallery', show: true, sort_order: 1, layout: 'card', content: {} },
      ];

      render(<SectionsEditor {...defaultProps} />);

      // Initially both collapsed, allExpanded is false
      expect(screen.getByTestId('all-expanded')).toHaveTextContent('false');

      // Click expand all
      await userEvent.click(screen.getByTestId('toggle-expand-all-btn'));

      // Both sections should be expanded
      expect(screen.getByTestId('expanded-1')).toHaveTextContent('true');
      expect(screen.getByTestId('expanded-2')).toHaveTextContent('true');
      expect(screen.getByTestId('all-expanded')).toHaveTextContent('true');
    });

    it('collapse all sets all filtered sections to collapsed', async () => {
      mockCRUDReturn.sections = [
        { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {} },
        { id: 2, type: 'gallery', label: 'Gallery', show: true, sort_order: 1, layout: 'card', content: {} },
      ];

      render(<SectionsEditor {...defaultProps} />);

      // Expand all first
      await userEvent.click(screen.getByTestId('toggle-expand-all-btn'));
      expect(screen.getByTestId('all-expanded')).toHaveTextContent('true');

      // Collapse all
      await userEvent.click(screen.getByTestId('toggle-expand-all-btn'));

      expect(screen.getByTestId('expanded-1')).toHaveTextContent('false');
      expect(screen.getByTestId('expanded-2')).toHaveTextContent('false');
      expect(screen.getByTestId('all-expanded')).toHaveTextContent('false');
    });

    it('calls onExpandedSectionChange with null when collapsing all', async () => {
      const onExpandedSectionChange = vi.fn();
      mockCRUDReturn.sections = [
        { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {} },
      ];

      render(<SectionsEditor {...defaultProps} onExpandedSectionChange={onExpandedSectionChange} />);

      // Expand all
      await userEvent.click(screen.getByTestId('toggle-expand-all-btn'));
      // Collapse all
      await userEvent.click(screen.getByTestId('toggle-expand-all-btn'));

      // Last call should be null (collapse all)
      expect(onExpandedSectionChange).toHaveBeenLastCalledWith(null);
    });
  });

  describe('page filter reset', () => {
    it('resets filter to "all" when selected page no longer exists', async () => {
      mockCRUDReturn.sections = [
        { id: 1, type: 'about', label: 'About Page', show: true, sort_order: 0, layout: 'card', content: {}, navigation_mode: 'page', page_slug: 'about' },
        { id: 2, type: 'gallery', label: 'Menu Section', show: true, sort_order: 1, layout: 'card', content: {}, navigation_mode: 'menu' },
      ];

      const { rerender } = render(<SectionsEditor {...defaultProps} />);

      // Filter to about page
      await userEvent.click(screen.getByTestId('filter-about-btn'));
      expect(screen.getByTestId('page-filter')).toHaveTextContent('about');

      // Remove the about page section — simulate change
      mockCRUDReturn.sections = [
        { id: 2, type: 'gallery', label: 'Menu Section', show: true, sort_order: 1, layout: 'card', content: {}, navigation_mode: 'menu' },
      ];

      // Re-render to trigger the useEffect that resets filter
      rerender(<SectionsEditor {...defaultProps} />);

      // Filter should reset to "all" since the "about" page no longer exists
      expect(screen.getByTestId('page-filter')).toHaveTextContent('all');
    });
  });

  describe('focusSectionId filter reset', () => {
    it('resets page filter to "all" when focused section is not in current filter', async () => {
      mockCRUDReturn.sections = [
        { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {}, navigation_mode: 'menu' },
        { id: 2, type: 'gallery', label: 'Gallery Page', show: true, sort_order: 1, layout: 'card', content: {}, navigation_mode: 'page', page_slug: 'about' },
      ];

      const { rerender } = render(<SectionsEditor {...defaultProps} />);

      // Filter to "main" — only menu section visible
      await userEvent.click(screen.getByTestId('filter-main-btn'));
      expect(screen.getByTestId('page-filter')).toHaveTextContent('main');
      expect(screen.getByTestId('filtered-count')).toHaveTextContent('1');

      // Focus on section 2 (page section, not visible under "main" filter)
      rerender(<SectionsEditor {...defaultProps} focusSectionId={2} />);

      // Filter should reset to "all" so the focused section becomes visible
      expect(screen.getByTestId('page-filter')).toHaveTextContent('all');
      expect(screen.getByTestId('filtered-count')).toHaveTextContent('2');
    });

    it('does not reset filter when focused section is already visible', async () => {
      mockCRUDReturn.sections = [
        { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {}, navigation_mode: 'menu' },
        { id: 2, type: 'gallery', label: 'Gallery Page', show: true, sort_order: 1, layout: 'card', content: {}, navigation_mode: 'page', page_slug: 'about' },
      ];

      const { rerender } = render(<SectionsEditor {...defaultProps} />);

      // Filter to "main"
      await userEvent.click(screen.getByTestId('filter-main-btn'));
      expect(screen.getByTestId('page-filter')).toHaveTextContent('main');

      // Focus on section 1 (menu section, visible under "main" filter)
      rerender(<SectionsEditor {...defaultProps} focusSectionId={1} />);

      // Filter should stay on "main"
      expect(screen.getByTestId('page-filter')).toHaveTextContent('main');
    });

    it('does not reset filter when filter is already "all"', () => {
      mockCRUDReturn.sections = [
        { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {}, navigation_mode: 'menu' },
      ];

      render(<SectionsEditor {...defaultProps} focusSectionId={999} />);

      // Filter should stay "all" (even though section 999 doesn't exist)
      expect(screen.getByTestId('page-filter')).toHaveTextContent('all');
    });
  });

  describe('expand navigates preview for separate-page sections', () => {
    it('calls onNavigateToPage when expanding a page-mode section', async () => {
      const onNavigateToPage = vi.fn();
      mockCRUDReturn.sections = [
        { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {}, navigation_mode: 'menu' },
        { id: 2, type: 'gallery', label: 'Gallery Page', show: true, sort_order: 1, layout: 'card', content: {}, navigation_mode: 'page', page_slug: 'gallery' },
      ];

      render(<SectionsEditor {...defaultProps} onNavigateToPage={onNavigateToPage} />);

      // Expand the page-mode section
      await userEvent.click(screen.getByTestId('toggle-expand-2'));

      expect(onNavigateToPage).toHaveBeenCalledWith('gallery');
    });

    it('calls onNavigateToPage when expanding a hidden+page section', async () => {
      const onNavigateToPage = vi.fn();
      mockCRUDReturn.sections = [
        { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {}, navigation_mode: 'menu' },
        { id: 2, type: 'form', label: 'Secret Form', show: true, sort_order: 1, layout: 'card', content: {}, navigation_mode: 'hidden', hidden_location: 'page', page_slug: 'secret-form' },
      ];

      render(<SectionsEditor {...defaultProps} onNavigateToPage={onNavigateToPage} />);

      // Expand the hidden+page section
      await userEvent.click(screen.getByTestId('toggle-expand-2'));

      expect(onNavigateToPage).toHaveBeenCalledWith('secret-form');
    });

    it('does not call onNavigateToPage when expanding a regular menu section', async () => {
      const onNavigateToPage = vi.fn();
      mockCRUDReturn.sections = [
        { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {}, navigation_mode: 'menu' },
      ];

      render(<SectionsEditor {...defaultProps} onNavigateToPage={onNavigateToPage} />);

      // Expand a regular section
      await userEvent.click(screen.getByTestId('toggle-expand-1'));

      expect(onNavigateToPage).not.toHaveBeenCalled();
    });

    it('does not call onNavigateToPage when collapsing a page-mode section', async () => {
      const onNavigateToPage = vi.fn();
      mockCRUDReturn.sections = [
        { id: 2, type: 'gallery', label: 'Gallery Page', show: true, sort_order: 0, layout: 'card', content: {}, navigation_mode: 'page', page_slug: 'gallery' },
      ];

      render(<SectionsEditor {...defaultProps} onNavigateToPage={onNavigateToPage} />);

      // Expand first
      await userEvent.click(screen.getByTestId('toggle-expand-2'));
      expect(onNavigateToPage).toHaveBeenCalledTimes(1);

      // Collapse — should not navigate
      await userEvent.click(screen.getByTestId('toggle-expand-2'));
      expect(onNavigateToPage).toHaveBeenCalledTimes(1); // still 1
    });
  });

  describe('import handling (lines 141-142)', () => {
    it('opens import dialog with csv format when import CSV is clicked', async () => {
      render(<SectionsEditor {...defaultProps} />);

      // Initially import is not open
      expect(screen.getByTestId('section-import').getAttribute('data-open')).toBe('false');

      // Click import CSV button
      await userEvent.click(screen.getByTestId('import-csv-btn'));

      // Import should now be open with csv format
      expect(screen.getByTestId('section-import').getAttribute('data-open')).toBe('true');
      expect(screen.getByTestId('section-import').getAttribute('data-format')).toBe('csv');
    });

    it('opens import dialog with json format when import JSON is clicked', async () => {
      render(<SectionsEditor {...defaultProps} />);

      // Click import JSON button
      await userEvent.click(screen.getByTestId('import-json-btn'));

      // Import should now be open with json format
      expect(screen.getByTestId('section-import').getAttribute('data-open')).toBe('true');
      expect(screen.getByTestId('section-import').getAttribute('data-format')).toBe('json');
    });
  });
});
