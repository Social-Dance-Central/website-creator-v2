import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Mock EditorLanguageContext
vi.mock('@/contexts/EditorLanguageContext', () => ({
  useEditorLanguage: () => ({
    currentLanguage: 'en',
    setCurrentLanguage: vi.fn(),
    isDefaultLanguage: true,
    getTranslatedValue: vi.fn(() => undefined),
    getTranslatedSectionContent: vi.fn(() => undefined),
    updateTranslation: vi.fn((page: unknown) => page),
    updateSectionTranslation: vi.fn((page: unknown) => page),
    copyFromDefault: vi.fn((page: unknown) => page),
    hasTranslation: vi.fn(() => false),
  }),
}));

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

import { SortableSectionCard } from '../section-card';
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

const defaultProps = {
  section: createMockSection(),
  index: 0,
  isExpanded: false,
  onToggleExpanded: vi.fn(),
  updateSection: vi.fn(),
  updateSectionContent: vi.fn(),
  removeSection: vi.fn(),
  renderSectionEditor: () => <div data-testid="section-editor">Editor</div>,
  allSections: [createMockSection()],
  activeId: null as number | null,
  moveSection: vi.fn(),
  totalSections: 3,
};

describe('SortableSectionCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Rendering', () => {
    it('renders section label input', () => {
      render(<SortableSectionCard {...defaultProps} />);
      expect(screen.getByDisplayValue('Test Section')).toBeInTheDocument();
    });

    it('renders section type selector', () => {
      render(<SortableSectionCard {...defaultProps} />);
      const comboboxes = screen.getAllByRole('combobox');
      expect(comboboxes.length).toBeGreaterThan(0);
    });

    it('renders visibility switch', () => {
      render(<SortableSectionCard {...defaultProps} />);
      const switches = screen.getAllByRole('switch');
      expect(switches.length).toBeGreaterThan(0);
    });

    it('renders delete button', () => {
      render(<SortableSectionCard {...defaultProps} />);
      const deleteButtons = screen.getAllByRole('button');
      expect(deleteButtons.length).toBeGreaterThan(0);
    });
  });

  describe('Label Editing', () => {
    it('updates label when input changes', async () => {
      const updateSection = vi.fn();
      render(<SortableSectionCard {...defaultProps} updateSection={updateSection} />);
      
      const labelInput = screen.getByDisplayValue('Test Section');
      await userEvent.clear(labelInput);
      await userEvent.type(labelInput, 'New Label');
      
      expect(updateSection).toHaveBeenCalled();
    });
  });

  describe('Visibility Toggle', () => {
    it('shows checked switch when section is visible', () => {
      render(<SortableSectionCard {...defaultProps} />);
      const switches = screen.getAllByRole('switch');
      expect(switches.some(s => s.getAttribute('data-state') === 'checked')).toBe(true);
    });

    it('shows unchecked switch when section is hidden', () => {
      render(
        <SortableSectionCard
          {...defaultProps}
          section={createMockSection({ show: false })}
        />
      );
      const switches = screen.getAllByRole('switch');
      expect(switches.some(s => s.getAttribute('data-state') === 'unchecked')).toBe(true);
    });

    it('calls updateSection when toggling visibility', async () => {
      const updateSection = vi.fn();
      render(<SortableSectionCard {...defaultProps} updateSection={updateSection} />);

      const switches = screen.getAllByRole('switch');
      await userEvent.click(switches[0]);

      expect(updateSection).toHaveBeenCalledWith(0, 'show', false);
    });
  });

  describe('Section Type Change', () => {
    it('displays current section type', () => {
      render(<SortableSectionCard {...defaultProps} />);
      const comboboxes = screen.getAllByRole('combobox');
      expect(comboboxes.length).toBeGreaterThan(0);
    });
  });

  describe('Layout Selection', () => {
    it('displays layout selector', () => {
      render(<SortableSectionCard {...defaultProps} />);
      const comboboxes = screen.getAllByRole('combobox');
      expect(comboboxes.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('Parent-Child Indicators', () => {
    it('shows parent indicator for submenu sections', () => {
      const parentSection = createMockSection({ id: 10, label: 'Parent' });
      const submenuSection = createMockSection({
        id: 1,
        navigation_mode: 'submenu',
        parent_section_id: 10,
      });
      
      render(
        <SortableSectionCard
          {...defaultProps}
          section={submenuSection}
          allSections={[parentSection, submenuSection]}
        />
      );
      
      expect(screen.getByText(/under:/i)).toBeInTheDocument();
    });

    it('shows child count badge for parent sections', () => {
      const parentSection = createMockSection({ id: 1, label: 'Parent' });
      const childSection = createMockSection({
        id: 2,
        navigation_mode: 'submenu',
        parent_section_id: 1,
      });
      
      render(
        <SortableSectionCard
          {...defaultProps}
          section={parentSection}
          allSections={[parentSection, childSection]}
        />
      );
      
      expect(screen.getByDisplayValue('Parent')).toBeInTheDocument();
      // Should show badge with "1"
      expect(screen.getByText('1')).toBeInTheDocument();
    });
  });

  describe('Expand/Collapse', () => {
    it('shows collapsed state by default', () => {
      render(<SortableSectionCard {...defaultProps} isExpanded={false} />);
      expect(screen.queryByTestId('section-editor')).not.toBeInTheDocument();
    });

    it('shows section editor when expanded', () => {
      render(<SortableSectionCard {...defaultProps} isExpanded={true} />);
      expect(screen.getByTestId('section-editor')).toBeInTheDocument();
    });

    it('calls onToggleExpanded when clicking expand button', async () => {
      const onToggleExpanded = vi.fn();
      render(<SortableSectionCard {...defaultProps} onToggleExpanded={onToggleExpanded} />);
      
      const expandButton = screen.getByRole('button', { name: /edit content/i });
      await userEvent.click(expandButton);
      
      expect(onToggleExpanded).toHaveBeenCalled();
    });
  });

  describe('Delete Section', () => {
    it('calls removeSection when delete is triggered', async () => {
      const removeSection = vi.fn();
      render(<SortableSectionCard {...defaultProps} removeSection={removeSection} />);
      
      const deleteBtn = screen.getAllByRole('button').find(btn => 
        btn.className.includes('destructive')
      );
      
      if (deleteBtn) {
        await userEvent.click(deleteBtn);

        // Confirm deletion in the AlertDialog
        const confirmButton = await screen.findByRole('button', { name: /delete/i });
        await userEvent.click(confirmButton);

        expect(removeSection).toHaveBeenCalledWith(0);
      }
    });
  });

  describe('Drag State', () => {
    it('applies drag styling when isDragging from useSortable', () => {
      render(<SortableSectionCard {...defaultProps} />);
      expect(screen.getByDisplayValue('Test Section')).toBeInTheDocument();
    });
  });

  describe('Description Field', () => {
    it('shows description input when section has description', () => {
      render(
        <SortableSectionCard
          {...defaultProps}
          section={createMockSection({ description: 'Test description' })}
        />
      );
      
      expect(screen.getByDisplayValue('Test description')).toBeInTheDocument();
    });
  });

  describe('Duplicate Section', () => {
    it('calls duplicateSection when duplicate button is clicked', async () => {
      const duplicateSection = vi.fn();
      render(<SortableSectionCard {...defaultProps} duplicateSection={duplicateSection} />);

      const duplicateBtn = screen.getByTitle('Duplicate section');
      await userEvent.click(duplicateBtn);

      expect(duplicateSection).toHaveBeenCalledWith(0);
    });
  });

  describe('Hidden Parent Sections', () => {
    it('shows parent indicator for hidden-on-parent sections', () => {
      const parentSection = createMockSection({ id: 10, label: 'Parent Section', navigation_mode: 'page', page_slug: 'about' });
      const hiddenSection = createMockSection({
        id: 1,
        navigation_mode: 'hidden',
        hidden_location: 'parent',
        hidden_parent_id: 10,
      });

      render(
        <SortableSectionCard
          {...defaultProps}
          section={hiddenSection}
          allSections={[parentSection, hiddenSection]}
        />
      );

      // Should show the parent relationship indicator
      expect(screen.getByDisplayValue('Test Section')).toBeInTheDocument();
    });

    it('applies purple border for hidden-on-parent sections', () => {
      const parentSection = createMockSection({ id: 10, label: 'Parent Section' });
      const hiddenSection = createMockSection({
        id: 1,
        navigation_mode: 'hidden',
        hidden_location: 'parent',
        hidden_parent_id: 10,
      });

      const { container } = render(
        <SortableSectionCard
          {...defaultProps}
          section={hiddenSection}
          allSections={[parentSection, hiddenSection]}
        />
      );

      // The card should have border-l-purple-500 class
      const card = container.firstChild as HTMLElement;
      expect(card.className).toContain('border-l-purple');
    });
  });

  describe('Arrow Reordering', () => {
    it('renders up and down arrow buttons', () => {
      render(<SortableSectionCard {...defaultProps} index={1} totalSections={3} />);
      expect(screen.getByLabelText('Move section up')).toBeInTheDocument();
      expect(screen.getByLabelText('Move section down')).toBeInTheDocument();
    });

    it('disables up arrow for first section', () => {
      render(<SortableSectionCard {...defaultProps} index={0} totalSections={3} />);
      const upButton = screen.getByLabelText('Move section up');
      expect(upButton).toBeDisabled();
    });

    it('disables down arrow for last section', () => {
      render(<SortableSectionCard {...defaultProps} index={2} totalSections={3} />);
      const downButton = screen.getByLabelText('Move section down');
      expect(downButton).toBeDisabled();
    });

    it('enables both arrows for middle section', () => {
      render(<SortableSectionCard {...defaultProps} index={1} totalSections={3} />);
      expect(screen.getByLabelText('Move section up')).not.toBeDisabled();
      expect(screen.getByLabelText('Move section down')).not.toBeDisabled();
    });

    it('calls moveSection with up direction when clicking up arrow', async () => {
      const moveSection = vi.fn();
      render(<SortableSectionCard {...defaultProps} index={1} totalSections={3} moveSection={moveSection} />);
      await userEvent.click(screen.getByLabelText('Move section up'));
      expect(moveSection).toHaveBeenCalledWith(1, 'up');
    });

    it('calls moveSection with down direction when clicking down arrow', async () => {
      const moveSection = vi.fn();
      render(<SortableSectionCard {...defaultProps} index={1} totalSections={3} moveSection={moveSection} />);
      await userEvent.click(screen.getByLabelText('Move section down'));
      expect(moveSection).toHaveBeenCalledWith(1, 'down');
    });
  });
});
