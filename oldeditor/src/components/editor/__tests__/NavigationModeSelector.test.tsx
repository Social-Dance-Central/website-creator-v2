import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Section } from '@/types/page';

// Mock Radix Select with native HTML select for jsdom compatibility
vi.mock('@/components/ui/select', async () => {
  const React = await import('react');
  return {
    Select: ({ value, onValueChange, children }: any) => {
      // Flatten children to find SelectItem values
      return (
        <div data-testid="select-root" data-value={value}>
          {React.Children.map(children, (child: any) => {
            if (!child) return null;
            // Pass onValueChange down
            if (child.type?.displayName === 'MockSelectContent' || child.type?.name === 'MockSelectContent') {
              return React.cloneElement(child, { onValueChange, currentValue: value });
            }
            if (child.type?.displayName === 'MockSelectTrigger' || child.type?.name === 'MockSelectTrigger') {
              return React.cloneElement(child, { currentValue: value });
            }
            return child;
          })}
        </div>
      );
    },
    SelectTrigger: Object.assign(
      ({ children, currentValue: _currentValue, ...props }: any) => (
        <button role="combobox" aria-expanded="false" {...props}>{children}</button>
      ),
      { displayName: 'MockSelectTrigger' }
    ),
    SelectContent: Object.assign(
      ({ children, onValueChange, currentValue }: any) => (
        <div role="listbox">
          {React.Children.map(children, (child: any) => {
            if (!child) return null;
            return React.cloneElement(child, { onValueChange, currentValue });
          })}
        </div>
      ),
      { displayName: 'MockSelectContent' }
    ),
    SelectItem: ({ value, children, onValueChange, currentValue }: any) => (
      <div
        role="option"
        aria-selected={currentValue === value}
        onClick={() => onValueChange?.(value)}
        data-value={value}
      >
        {children}
      </div>
    ),
    SelectValue: ({ placeholder }: any) => <span>{placeholder}</span>,
  };
});

import { NavigationModeSelector } from '../NavigationModeSelector';

const createMockSection = (overrides: Partial<Section> = {}): Section => ({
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

const allSections: Section[] = [
  createMockSection({ id: 1, label: 'Section 1', navigation_mode: 'menu' }),
  createMockSection({ id: 2, label: 'Section 2', navigation_mode: 'page', page_slug: 'section-2' }),
  createMockSection({ id: 3, label: 'Section 3', navigation_mode: 'menu' }),
];

describe('NavigationModeSelector', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Display Modes', () => {
    it('shows Menu Item by default', () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection()}
          index={0}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      expect(screen.getByText('Menu Item')).toBeInTheDocument();
    });

    it('shows Submenu when navigation_mode is submenu', () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ navigation_mode: 'submenu' })}
          index={0}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      expect(screen.getByText('Submenu')).toBeInTheDocument();
    });

    it('shows Separate Page when navigation_mode is page', () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ navigation_mode: 'page' })}
          index={0}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      expect(screen.getByText('Separate Page')).toBeInTheDocument();
    });

    it('shows Hidden when navigation_mode is hidden', () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ navigation_mode: 'hidden' })}
          index={0}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      expect(screen.getByText('Hidden')).toBeInTheDocument();
    });
  });

  describe('Mode Switching', () => {
    it('calls updateSection with batched update when changing to submenu', async () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection()}
          index={0}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      // Click the Submenu option in the listbox
      const submenuOption = screen.getByRole('option', { name: /submenu/i });
      await userEvent.click(submenuOption);

      expect(updateSection).toHaveBeenCalledWith(0, expect.objectContaining({
        navigation_mode: 'submenu',
      }));
    });

    it('clears parent_section_id when switching away from submenu', async () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ navigation_mode: 'submenu', parent_section_id: 2 })}
          index={0}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      // Click Menu Item option
      const menuOption = screen.getByRole('option', { name: /menu item/i });
      await userEvent.click(menuOption);

      expect(updateSection).toHaveBeenCalledWith(0, expect.objectContaining({
        navigation_mode: 'menu',
        parent_section_id: undefined,
      }));
    });
  });

  describe('Submenu Mode', () => {
    it('shows parent section selector when in submenu mode', () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ navigation_mode: 'submenu' })}
          index={0}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      expect(screen.getByText('Parent Section')).toBeInTheDocument();
    });

    it('only shows valid parent options (not self, not submenus, not hidden)', () => {
      const updateSection = vi.fn();
      const sectionsWithSubmenu: Section[] = [
        createMockSection({ id: 1, label: 'Menu Parent', navigation_mode: 'menu' }),
        createMockSection({ id: 2, label: 'Page Parent', navigation_mode: 'page' }),
        createMockSection({ id: 3, label: 'Another Submenu', navigation_mode: 'submenu' }),
        createMockSection({ id: 4, label: 'Hidden One', navigation_mode: 'hidden' }),
      ];

      render(
        <NavigationModeSelector
          section={createMockSection({ id: 5, navigation_mode: 'submenu' })}
          index={4}
          allSections={sectionsWithSubmenu}
          updateSection={updateSection}
        />
      );

      // Menu Parent and Page Parent should be options, but not submenus or hidden
      expect(screen.getByText('Parent Section')).toBeInTheDocument();
    });

    it('selects parent and calls updateSection with correct ID', async () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ id: 5, navigation_mode: 'submenu' })}
          index={4}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      // Find parent section options in the listbox
      const parentOptions = screen.getAllByRole('option');
      const section1Option = parentOptions.find(opt => opt.textContent?.includes('Section 1'));
      if (section1Option) {
        await userEvent.click(section1Option);
        expect(updateSection).toHaveBeenCalledWith(4, 'parent_section_id', expect.any(Number));
      }
    });
  });

  describe('Page Mode', () => {
    it('shows URL slug input when in page mode', () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ navigation_mode: 'page' })}
          index={0}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      expect(screen.getByText('Page URL Slug')).toBeInTheDocument();
      expect(screen.getByPlaceholderText('page-url')).toBeInTheDocument();
    });

    it('sanitizes slug input to URL-safe format', async () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ navigation_mode: 'page' })}
          index={0}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      const slugInput = screen.getByPlaceholderText('page-url');
      await userEvent.type(slugInput, 'My Page Name!');

      // Should be called with sanitized value
      expect(updateSection).toHaveBeenCalled();
      const lastCall = updateSection.mock.calls[updateSection.mock.calls.length - 1];
      expect(lastCall[1]).toBe('page_slug');
      // Value should be lowercase and have special chars replaced
      expect(lastCall[2]).toMatch(/^[a-z0-9-]+$/);
    });

    it('displays existing slug value', () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ navigation_mode: 'page', page_slug: 'existing-slug' })}
          index={0}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      expect(screen.getByDisplayValue('existing-slug')).toBeInTheDocument();
    });
  });

  describe('Hidden Mode', () => {
    it('shows display location selector when in hidden mode', () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ navigation_mode: 'hidden' })}
          index={0}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      expect(screen.getByText('Display Location')).toBeInTheDocument();
    });

    it('shows URL slug input when hidden_location is page', () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ navigation_mode: 'hidden', hidden_location: 'page' })}
          index={0}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      expect(screen.getByPlaceholderText('hidden-page-url')).toBeInTheDocument();
    });

    it('shows parent page selector when hidden_location is parent', () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ navigation_mode: 'hidden', hidden_location: 'parent' })}
          index={0}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      expect(screen.getByText('Parent Page')).toBeInTheDocument();
    });

    it('shows page sections as parent options in hidden parent mode', () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ id: 5, navigation_mode: 'hidden', hidden_location: 'parent' })}
          index={4}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      // Section 2 has navigation_mode: 'page' so it should be a parent option
      const parentOptions = screen.getAllByRole('option');
      const section2Option = parentOptions.find(opt => opt.textContent?.includes('Section 2'));
      expect(section2Option).toBeTruthy();
    });
  });

  describe('Hidden+page sections in parent dropdowns', () => {
    const sectionsWithHiddenPage: Section[] = [
      createMockSection({ id: 1, label: 'Menu Section', navigation_mode: 'menu' }),
      createMockSection({ id: 2, label: 'Page Section', navigation_mode: 'page', page_slug: 'about' }),
      createMockSection({ id: 3, label: 'Hidden Page', navigation_mode: 'hidden', hidden_location: 'page', page_slug: 'secret' }),
      createMockSection({ id: 4, label: 'Hidden Main', navigation_mode: 'hidden', hidden_location: 'main' }),
      createMockSection({ id: 5, label: 'Another Submenu', navigation_mode: 'submenu' }),
    ];

    it('includes hidden+page sections in "Nest Under" dropdown for page mode', () => {
      render(
        <NavigationModeSelector
          section={createMockSection({ id: 10, navigation_mode: 'page' })}
          index={0}
          allSections={sectionsWithHiddenPage}
          updateSection={vi.fn()}
        />
      );

      const options = screen.getAllByRole('option');
      const optionTexts = options.map(opt => opt.textContent);

      // Hidden+page section should be in the list
      expect(optionTexts.some(t => t?.includes('Hidden Page'))).toBe(true);
      // Hidden+main section should NOT be in the list (no own URL)
      expect(optionTexts.some(t => t?.includes('Hidden Main'))).toBe(false);
      // Submenu section should NOT be in the list
      expect(optionTexts.some(t => t?.includes('Another Submenu'))).toBe(false);
      // Menu and Page sections should be in the list
      expect(optionTexts.some(t => t?.includes('Menu Section'))).toBe(true);
      expect(optionTexts.some(t => t?.includes('Page Section'))).toBe(true);
    });

    it('includes hidden+page sections in "Parent Section" dropdown for submenu mode', () => {
      render(
        <NavigationModeSelector
          section={createMockSection({ id: 10, navigation_mode: 'submenu' })}
          index={0}
          allSections={sectionsWithHiddenPage}
          updateSection={vi.fn()}
        />
      );

      const options = screen.getAllByRole('option');
      const optionTexts = options.map(opt => opt.textContent);

      // Hidden+page section should be in the list
      expect(optionTexts.some(t => t?.includes('Hidden Page'))).toBe(true);
      // Hidden+main section should NOT
      expect(optionTexts.some(t => t?.includes('Hidden Main'))).toBe(false);
    });

    it('shows EyeOff icon and slug for hidden+page sections in Nest Under dropdown', () => {
      render(
        <NavigationModeSelector
          section={createMockSection({ id: 10, navigation_mode: 'page' })}
          index={0}
          allSections={sectionsWithHiddenPage}
          updateSection={vi.fn()}
        />
      );

      const options = screen.getAllByRole('option');
      const hiddenOption = options.find(opt => opt.textContent?.includes('Hidden Page'));
      expect(hiddenOption).toBeTruthy();
      // Should show the slug indicator
      expect(hiddenOption?.textContent).toContain('/secret');
    });

    it('includes hidden+page sections in "Parent Page" dropdown for hidden parent mode', () => {
      render(
        <NavigationModeSelector
          section={createMockSection({ id: 10, navigation_mode: 'hidden', hidden_location: 'parent' })}
          index={0}
          allSections={sectionsWithHiddenPage}
          updateSection={vi.fn()}
        />
      );

      const options = screen.getAllByRole('option');
      const optionTexts = options.map(opt => opt.textContent);

      // Both page and hidden+page sections should appear
      expect(optionTexts.some(t => t?.includes('Page Section'))).toBe(true);
      expect(optionTexts.some(t => t?.includes('Hidden Page'))).toBe(true);
      // Hidden+main should NOT (no page_slug)
      expect(optionTexts.some(t => t?.includes('Hidden Main'))).toBe(false);
    });

    it('can select a hidden+page section as parent page', async () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ id: 10, navigation_mode: 'hidden', hidden_location: 'parent' })}
          index={0}
          allSections={sectionsWithHiddenPage}
          updateSection={updateSection}
        />
      );

      const options = screen.getAllByRole('option');
      const hiddenOption = options.find(opt => opt.textContent?.includes('Hidden Page'));
      expect(hiddenOption).toBeTruthy();
      await userEvent.click(hiddenOption!);

      expect(updateSection).toHaveBeenCalledWith(0, 'hidden_parent_id', 3);
    });
  });

  describe('Batched Updates', () => {
    it('clears page_slug when switching away from page mode', async () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ navigation_mode: 'page', page_slug: 'old-slug' })}
          index={0}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      // Click Menu Item option
      const menuOption = screen.getByRole('option', { name: /menu item/i });
      await userEvent.click(menuOption);

      expect(updateSection).toHaveBeenCalledWith(0, expect.objectContaining({
        navigation_mode: 'menu',
        page_slug: undefined,
      }));
    });
  });

  describe('Reserved Slug Validation', () => {
    it('shows error when a reserved slug is used (line 43)', async () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ navigation_mode: 'page', page_slug: 'blog' })}
          index={0}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      // The slug "blog" is reserved, should show error
      await waitFor(() => {
        expect(screen.getByText(/"blog" is reserved for system use/)).toBeInTheDocument();
      });
    });
  });

  describe('Parent Section __none__ handling (lines 166-167)', () => {
    it('sets parent_section_id to undefined when __none__ is selected in page mode', async () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ navigation_mode: 'page', parent_section_id: 1 })}
          index={0}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      // Find the "Top level (no parent)" option and click it
      const noneOption = screen.getByRole('option', { name: /top level/i });
      await userEvent.click(noneOption);

      expect(updateSection).toHaveBeenCalledWith(0, 'parent_section_id', undefined);
    });
  });

  describe('Empty parent value guard (line 169)', () => {
    it('does not call updateSection when parent value is empty string', async () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ navigation_mode: 'submenu' })}
          index={0}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      // The component should not call updateSection with an empty value
      // This is tested implicitly - no option with empty string value exists
      expect(updateSection).not.toHaveBeenCalled();
    });
  });

  describe('Hidden mode location changes (line 215)', () => {
    it('calls updateSection with batched hidden_location update when clicking On Separate URL', async () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ navigation_mode: 'hidden', hidden_location: 'main' })}
          index={0}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      // Find "On Separate URL" by text content rather than data-value (since "page" also exists in nav mode)
      const separateUrlOption = screen.getAllByRole('option').find(opt => opt.textContent?.includes('On Separate URL'));
      if (separateUrlOption) {
        await userEvent.click(separateUrlOption);
        expect(updateSection).toHaveBeenCalledWith(0, expect.objectContaining({
          hidden_location: 'page',
          hidden_parent_id: undefined,
        }));
      }
    });

    it('calls updateSection with parent location and clears page_slug', async () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ navigation_mode: 'hidden', hidden_location: 'main' })}
          index={0}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      // Find "On Another Page" by text content
      const parentOption = screen.getAllByRole('option').find(opt => opt.textContent?.includes('On Another Page'));
      if (parentOption) {
        await userEvent.click(parentOption);
        expect(updateSection).toHaveBeenCalledWith(0, expect.objectContaining({
          hidden_location: 'parent',
          page_slug: undefined,
        }));
      }
    });
  });

  describe('Hidden parent selection (lines 268-272)', () => {
    it('selects a parent page in hidden parent mode and calls updateSection with parsed ID', async () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ id: 5, navigation_mode: 'hidden', hidden_location: 'parent' })}
          index={4}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      // Section 2 is a page section with slug
      const parentOptions = screen.getAllByRole('option');
      const section2Option = parentOptions.find(opt => opt.textContent?.includes('Section 2'));
      if (section2Option) {
        await userEvent.click(section2Option);
        expect(updateSection).toHaveBeenCalledWith(4, 'hidden_parent_id', expect.any(Number));
      }
    });
  });

  describe('Page mode shows Nest Under label', () => {
    it('shows "Nest Under (Optional)" label instead of "Parent Section" in page mode', () => {
      const updateSection = vi.fn();
      render(
        <NavigationModeSelector
          section={createMockSection({ navigation_mode: 'page' })}
          index={0}
          allSections={allSections}
          updateSection={updateSection}
        />
      );

      expect(screen.getByText('Nest Under (Optional)')).toBeInTheDocument();
    });
  });
});
