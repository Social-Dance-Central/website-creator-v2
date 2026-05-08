import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

// Mock dnd-kit
vi.mock('@dnd-kit/sortable', () => ({
  useSortable: () => ({
    attributes: {},
    listeners: {},
    setNodeRef: vi.fn(),
    transform: null,
    transition: null,
    isDragging: false,
  }),
}));

vi.mock('@dnd-kit/utilities', () => ({
  CSS: { Transform: { toString: () => '' } },
}));

// Mock child components
vi.mock('../ParentRelationshipBadge', () => ({
  ParentRelationshipBadge: ({ parentInfo, onRemoveParent }: any) => (
    <div data-testid="parent-badge">
      {parentInfo.type}: {parentInfo.label}
      <button data-testid="remove-parent-btn" onClick={onRemoveParent}>Remove Parent</button>
    </div>
  ),
}));

vi.mock('../SectionCardHeader', () => ({
  SectionCardHeader: ({ section }: any) => (
    <div data-testid="section-card-header">{section.label}</div>
  ),
}));

vi.mock('../SectionSelectors', () => ({
  SectionSelectors: () => <div data-testid="section-selectors" />,
}));

vi.mock('../SectionContentEditor', () => ({
  SectionContentEditor: () => <div data-testid="section-content-editor" />,
}));

vi.mock('../../NavigationModeSelector', () => ({
  NavigationModeSelector: () => <div data-testid="navigation-mode-selector" />,
}));

vi.mock('../../DropZone', () => ({
  DropZone: () => <div data-testid="drop-zone" />,
}));

import { SortableSectionCard } from '../index';

const makeSection = (overrides: any = {}) => ({
  id: 1,
  type: 'about',
  label: 'Test Section',
  layout: 'card',
  show: true,
  content: {},
  navigation_mode: 'menu',
  sort_order: 0,
  ...overrides,
});

describe('SortableSectionCard', () => {
  const defaultProps = {
    section: makeSection(),
    index: 0,
    isExpanded: false,
    onToggleExpanded: vi.fn(),
    updateSection: vi.fn(),
    updateSectionContent: vi.fn(),
    removeSection: vi.fn(),
    renderSectionEditor: vi.fn(),
    allSections: [] as any[],
    page: { id: 'p1', owner_id: 'u1', title: 'Test' },
    moveSection: vi.fn(),
    totalSections: 1,
    duplicateSection: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders section card', () => {
    render(<SortableSectionCard {...defaultProps} />);
    expect(screen.getByTestId('section-card-header')).toBeInTheDocument();
  });

  it('does not show parent badge for non-child section', () => {
    render(<SortableSectionCard {...defaultProps} />);
    expect(screen.queryByTestId('parent-badge')).not.toBeInTheDocument();
  });

  it('shows parent badge for submenu child section', () => {
    const parent = makeSection({ id: 2, label: 'Parent Section' });
    const section = makeSection({
      id: 1,
      navigation_mode: 'submenu',
      parent_section_id: 2,
    });

    render(
      <SortableSectionCard
        {...defaultProps}
        section={section}
        allSections={[section, parent]}
      />
    );

    expect(screen.getByTestId('parent-badge')).toBeInTheDocument();
    expect(screen.getByTestId('parent-badge')).toHaveTextContent('submenu: Parent Section');
  });

  it('calls updateSection to remove parent when remove parent is clicked (line 78)', () => {
    const updateSection = vi.fn();
    const parent = makeSection({ id: 2, label: 'Parent Section' });
    const section = makeSection({
      id: 1,
      navigation_mode: 'submenu',
      parent_section_id: 2,
    });

    render(
      <SortableSectionCard
        {...defaultProps}
        section={section}
        index={0}
        updateSection={updateSection}
        allSections={[section, parent]}
      />
    );

    fireEvent.click(screen.getByTestId('remove-parent-btn'));

    expect(updateSection).toHaveBeenCalledWith(0, {
      navigation_mode: 'menu',
      parent_section_id: undefined,
      hidden_location: undefined,
      hidden_parent_id: undefined,
    });
  });

  it('shows parent badge for hidden-on-parent section', () => {
    const parent = makeSection({ id: 2, label: 'Page Section', navigation_mode: 'page', page_slug: 'test-page' });
    const section = makeSection({
      id: 1,
      navigation_mode: 'hidden',
      hidden_location: 'parent',
      hidden_parent_id: 2,
    });

    render(
      <SortableSectionCard
        {...defaultProps}
        section={section}
        allSections={[section, parent]}
      />
    );

    expect(screen.getByTestId('parent-badge')).toBeInTheDocument();
    expect(screen.getByTestId('parent-badge')).toHaveTextContent('hidden: Page Section');
  });

  describe('hidden+page section indicator', () => {
    it('shows hidden page badge with slug for hidden+page sections', () => {
      const section = makeSection({
        id: 1,
        navigation_mode: 'hidden',
        hidden_location: 'page',
        page_slug: 'secret-form',
      });

      render(<SortableSectionCard {...defaultProps} section={section} />);

      expect(screen.getByText(/Hidden page: \/secret-form/)).toBeInTheDocument();
    });

    it('applies amber left-border class for hidden+page sections', () => {
      const section = makeSection({
        id: 1,
        navigation_mode: 'hidden',
        hidden_location: 'page',
        page_slug: 'secret-form',
      });

      const { container } = render(<SortableSectionCard {...defaultProps} section={section} />);

      // The Card element should have amber border styling
      const card = container.querySelector('[data-section-id="1"]');
      expect(card?.className).toContain('border-l-amber-500');
    });

    it('shows Preview button when onNavigateToPage is provided', () => {
      const section = makeSection({
        id: 1,
        navigation_mode: 'hidden',
        hidden_location: 'page',
        page_slug: 'secret-form',
      });

      render(
        <SortableSectionCard
          {...defaultProps}
          section={section}
          onNavigateToPage={vi.fn()}
        />
      );

      expect(screen.getByText('Preview')).toBeInTheDocument();
    });

    it('calls onNavigateToPage with page_slug when Preview is clicked', () => {
      const onNavigateToPage = vi.fn();
      const section = makeSection({
        id: 1,
        navigation_mode: 'hidden',
        hidden_location: 'page',
        page_slug: 'secret-form',
      });

      render(
        <SortableSectionCard
          {...defaultProps}
          section={section}
          onNavigateToPage={onNavigateToPage}
        />
      );

      fireEvent.click(screen.getByText('Preview'));
      expect(onNavigateToPage).toHaveBeenCalledWith('secret-form');
    });

    it('does not show Preview button when onNavigateToPage is not provided', () => {
      const section = makeSection({
        id: 1,
        navigation_mode: 'hidden',
        hidden_location: 'page',
        page_slug: 'secret-form',
      });

      render(<SortableSectionCard {...defaultProps} section={section} />);

      expect(screen.queryByText('Preview')).not.toBeInTheDocument();
    });

    it('does not show hidden page badge for non-hidden sections', () => {
      const section = makeSection({ navigation_mode: 'menu' });

      render(<SortableSectionCard {...defaultProps} section={section} />);

      expect(screen.queryByText(/Hidden page:/)).not.toBeInTheDocument();
    });

    it('does not show hidden page badge for hidden sections without page location', () => {
      const section = makeSection({
        navigation_mode: 'hidden',
        hidden_location: 'main',
      });

      render(<SortableSectionCard {...defaultProps} section={section} />);

      expect(screen.queryByText(/Hidden page:/)).not.toBeInTheDocument();
    });
  });
});
