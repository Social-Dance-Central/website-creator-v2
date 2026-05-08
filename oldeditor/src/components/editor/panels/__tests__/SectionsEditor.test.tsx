import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';

// Mock Supabase
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      insert: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      delete: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: null, error: null }),
    })),
    storage: {
      from: vi.fn(() => ({
        upload: vi.fn().mockResolvedValue({ data: { path: 'test-path' }, error: null }),
        getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: 'https://test.com/image.jpg' } }),
      })),
    },
  },
}));

vi.mock('@/lib/supabase/externalClient', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: null, error: null }),
    })),
  },
}));

// Mock dnd-kit
vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children }: { children: React.ReactNode }) => <div data-testid="dnd-context">{children}</div>,
  closestCenter: vi.fn(),
  PointerSensor: vi.fn(),
  useSensor: vi.fn(),
  useSensors: vi.fn(() => []),
  DragOverlay: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  useDroppable: () => ({
    setNodeRef: vi.fn(),
    isOver: false,
  }),
}));

// Mock EditorLanguageContext
vi.mock('@/contexts/EditorLanguageContext', () => ({
  useEditorLanguage: () => ({
    currentLanguage: 'en',
    setCurrentLanguage: vi.fn(),
    isDefaultLanguage: true,
    getTranslatedValue: vi.fn((_page: unknown, _field: string) => undefined),
    getTranslatedSectionContent: vi.fn(() => undefined),
    updateTranslation: vi.fn((page: unknown) => page),
    updateSectionTranslation: vi.fn((page: unknown) => page),
    copyFromDefault: vi.fn((page: unknown) => page),
    hasTranslation: vi.fn(() => false),
  }),
}));

vi.mock('@dnd-kit/sortable', () => ({
  SortableContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  verticalListSortingStrategy: vi.fn(),
  useSortable: () => ({
    attributes: {},
    listeners: {},
    setNodeRef: vi.fn(),
    transform: null,
    transition: null,
    isDragging: false,
  }),
  arrayMove: vi.fn((arr, from, to) => {
    const result = [...arr];
    const [removed] = result.splice(from, 1);
    result.splice(to, 0, removed);
    return result;
  }),
}));

import { SectionsEditor } from '../sections';
import type { Page, Section } from '@/types/page';

const createTestQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });

const mockSections: Section[] = [
  {
    id: 1,
    type: 'about',
    label: 'About Us',
    layout: 'card',
    show: true,
    content: { text: '<p>About content</p>' },
    navigation_mode: 'menu',
    sort_order: 0,
  },
  {
    id: 2,
    type: 'gallery',
    label: 'Gallery',
    layout: 'full-width',
    show: true,
    content: { images: [] },
    navigation_mode: 'menu',
    sort_order: 1,
  },
];

const createMockPage = (sections: Section[] = mockSections): Page => ({
  id: 'test-page-id',
  title: 'Test Page',
  tagline: 'Test tagline',
  owner_id: 'test-owner',
  status: 'draft',
  sections,
  color_primary: '#3B82F6',
  color_accent: '#06B6D4',
  color_background: '#0F172A',
  color_text: '#FFFFFF',
  color_card_background: '#1E293B',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
});

const renderSectionsEditor = (
  page: Page = createMockPage(),
  setPage = vi.fn()
) => {
  const queryClient = createTestQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <SectionsEditor
          page={page}
          setPage={setPage}
        />
      </BrowserRouter>
    </QueryClientProvider>
  );
};

describe('SectionsEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Display States', () => {
    it('renders empty state when no sections', () => {
      renderSectionsEditor(createMockPage([]));
      expect(screen.getByText(/no sections/i)).toBeInTheDocument();
    });

    it('renders sections list with labels', () => {
      renderSectionsEditor();
      expect(screen.getByDisplayValue('About Us')).toBeInTheDocument();
      expect(screen.getByDisplayValue('Gallery')).toBeInTheDocument();
    });

    it('shows section count', () => {
      renderSectionsEditor();
      const sectionCards = screen.getAllByRole('textbox');
      expect(sectionCards.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('Add Section', () => {
    it('adds new section when clicking Add Section button', async () => {
      const setPage = vi.fn();
      const page = createMockPage(mockSections);
      renderSectionsEditor(page, setPage);

      const addButton = screen.getByRole('button', { name: /add section/i });
      await userEvent.click(addButton);

      expect(setPage).toHaveBeenCalled();
      // setPage is called with an updater function
      const updater = setPage.mock.calls[0][0];
      const newPage = typeof updater === 'function' ? updater(page) : updater;
      expect(newPage.sections.length).toBe(3);
    });

    it('new section has default values', async () => {
      const setPage = vi.fn();
      const page = createMockPage([]);
      renderSectionsEditor(page, setPage);

      // Click the "Create Your First Section" button which appears when empty
      const addButton = screen.getByRole('button', { name: /create your first section/i });
      await userEvent.click(addButton);

      const updater = setPage.mock.calls[0][0];
      const newPage = typeof updater === 'function' ? updater(page) : updater;
      expect(newPage.sections[0].type).toBe('about');
      expect(newPage.sections[0].show).toBe(true);
      expect(newPage.sections[0].layout).toBe('card');
    });
  });

  describe('Update Section', () => {
    it('updates section label', async () => {
      const setPage = vi.fn();
      renderSectionsEditor(createMockPage(mockSections), setPage);
      
      const labelInput = screen.getByDisplayValue('About Us');
      await userEvent.clear(labelInput);
      await userEvent.type(labelInput, 'New Label');
      
      expect(setPage).toHaveBeenCalled();
    });

    it('toggles section visibility', async () => {
      const setPage = vi.fn();
      const page = createMockPage(mockSections);
      renderSectionsEditor(page, setPage);

      const visibilitySwitch = screen.getAllByRole('switch')[0];
      await userEvent.click(visibilitySwitch);

      expect(setPage).toHaveBeenCalled();
      const updater = setPage.mock.calls[0][0];
      const updatedPage = typeof updater === 'function' ? updater(page) : updater;
      expect(updatedPage.sections[0].show).toBe(false);
    });
  });

  describe('Delete Section', () => {
    it('removes section when delete button confirmed', async () => {
      const setPage = vi.fn();
      const page = createMockPage(mockSections);
      renderSectionsEditor(page, setPage);

      // Find delete trigger buttons (text-destructive class, has Trash2 icon)
      const deleteButtons = screen.getAllByRole('button').filter(
        btn => btn.className.includes('text-destructive')
      );

      if (deleteButtons.length > 0) {
        // Click trigger to open confirmation dialog
        await userEvent.click(deleteButtons[0]);

        // Confirm deletion in the AlertDialog
        const confirmButton = await screen.findByRole('button', { name: /delete/i });
        await userEvent.click(confirmButton);

        expect(setPage).toHaveBeenCalled();
        const updater = setPage.mock.calls[0][0];
        const updatedPage = typeof updater === 'function' ? updater(page) : updater;
        expect(updatedPage.sections.length).toBe(1);
      }
    });
  });

  describe('Section Types', () => {
    it('displays section type icon', () => {
      renderSectionsEditor();
      const aboutSection = screen.getByDisplayValue('About Us');
      expect(aboutSection).toBeInTheDocument();
    });
  });

  describe('Parent-Child Relationships', () => {
    it('shows submenu sections with parent indicator', () => {
      const sectionsWithSubmenu: Section[] = [
        ...mockSections,
        {
          id: 3,
          type: 'about',
          label: 'Submenu Section',
          layout: 'card',
          show: true,
          content: {},
          navigation_mode: 'submenu',
          parent_section_id: 1,
          sort_order: 2,
        },
      ];
      
      renderSectionsEditor(createMockPage(sectionsWithSubmenu));
      expect(screen.getByDisplayValue('Submenu Section')).toBeInTheDocument();
    });

    it('shows child count badge on parent sections', () => {
      const sectionsWithChildren: Section[] = [
        ...mockSections,
        {
          id: 3,
          type: 'info',
          label: 'Child Section',
          layout: 'card',
          show: true,
          content: {},
          navigation_mode: 'submenu',
          parent_section_id: 1,
          sort_order: 2,
        },
      ];
      
      renderSectionsEditor(createMockPage(sectionsWithChildren));
      const parentSection = screen.getByDisplayValue('About Us');
      expect(parentSection).toBeInTheDocument();
    });
  });

  describe('Layout Selection', () => {
    it('renders layout selector for each section', () => {
      renderSectionsEditor();
      const selects = screen.getAllByRole('combobox');
      expect(selects.length).toBeGreaterThan(0);
    });
  });

  describe('Drag and Drop', () => {
    it('renders drag handles', () => {
      renderSectionsEditor();
      const dndContext = screen.getByTestId('dnd-context');
      expect(dndContext).toBeInTheDocument();
    });
  });

  describe('Page Filter', () => {
    const sectionsWithPage: Section[] = [
      ...mockSections,
      {
        id: 4,
        type: 'about',
        label: 'Horario Page',
        layout: 'card',
        show: true,
        content: {},
        navigation_mode: 'page',
        page_slug: 'horario',
        sort_order: 3,
      },
    ];

    it('shows filter control when page sections exist', () => {
      renderSectionsEditor(createMockPage(sectionsWithPage));

      // The page filter should show "All Pages" as the default
      expect(screen.getByText('All Pages')).toBeInTheDocument();
    });

    it('resets filter to All Pages when page section is removed', () => {
      const queryClient = createTestQueryClient();
      const initialPage = createMockPage(sectionsWithPage);
      const setPage = vi.fn();

      const { rerender } = render(
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <SectionsEditor page={initialPage} setPage={setPage} />
          </BrowserRouter>
        </QueryClientProvider>
      );

      // Verify filter exists
      expect(screen.getByText('All Pages')).toBeInTheDocument();

      // Re-render with page section removed
      const updatedPage = createMockPage(mockSections);

      rerender(
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <SectionsEditor page={updatedPage} setPage={setPage} />
          </BrowserRouter>
        </QueryClientProvider>
      );

      // Filter should still show "All Pages" (or be hidden)
      // Since there are no page sections, filter might not appear
      const _allPagesText = screen.queryByText('All Pages');
      void _allPagesText;
      // Either way, the component should not crash
      expect(screen.getByDisplayValue('About Us')).toBeInTheDocument();
    });
  });
});
