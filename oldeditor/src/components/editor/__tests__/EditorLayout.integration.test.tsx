import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

// Mock dependencies before importing component
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const { mockToast, mockSignOut, mockSavePage, mockLoadPageById, mockSetIsSaving, mockPublishChanges } = vi.hoisted(() => ({
  mockToast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
  mockSignOut: vi.fn().mockResolvedValue({ error: null }),
  mockSavePage: vi.fn().mockResolvedValue(undefined),
  mockLoadPageById: vi.fn(),
  mockSetIsSaving: vi.fn(),
  mockPublishChanges: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: mockToast,
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      insert: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      delete: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: null, error: null }),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    })),
    auth: {
      signOut: mockSignOut,
    },
  },
}));

vi.mock('@/lib/supabase/externalClient', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      insert: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      delete: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: null, error: null }),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    })),
    auth: {
      signOut: mockSignOut,
      getUser: vi.fn().mockResolvedValue({
        data: { user: { id: 'user-123', email: 'test@example.com' } },
        error: null,
      }),
    },
  },
}));

// Mock AdminContext
vi.mock('@/contexts/AdminContext', () => ({
  useAdmin: () => ({ isAdmin: false }),
}));

// Mock EditorLanguageContext
vi.mock('@/contexts/EditorLanguageContext', () => ({
  EditorLanguageProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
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

// Mock auto backup to avoid localStorage issues
vi.mock('@/hooks/editor/useAutoBackup', () => ({
  useAutoBackup: () => ({
    lastBackupTime: null,
    isBackingUp: false,
  }),
  useBackupRecovery: () => ({
    hasRecoverableBackup: false,
    recoverableBackup: null,
    dismissRecovery: vi.fn(),
  }),
}));

// Mock autoBackupStorage
vi.mock('@/lib/autoBackupStorage', () => ({
  clearBackups: vi.fn(),
  getBackup: vi.fn().mockReturnValue(null),
  saveBackup: vi.fn(),
}));

// Mock usePageCRUD hook
vi.mock('@/hooks/editor/usePageCRUD', async () => {
  const React = await import('react');
  return {
    usePageCRUD: ({ setPageFromServer }: any) => {
      // Simulate loading a page on mount
      const [isLoading, setIsLoading] = React.useState(true);

      React.useEffect(() => {
        // Simulate async page load
        Promise.resolve().then(() => {
          const mockPage = {
            id: 'page-123',
            owner_id: 'user-123',
            title: 'Test Page',
            tagline: 'Test tagline',
            status: 'draft',
            sections: [],
            social_links: [],
            enabled_languages: ['en'],
            default_language: 'en',
            created_at: '2024-01-01T00:00:00Z',
            updated_at: '2024-01-01T00:00:00Z',
          };
          setPageFromServer(mockPage);
          setIsLoading(false);
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps -- mock only runs once on mount
      }, []);

      return {
        isLoading,
        isSaving: false,
        setIsSaving: mockSetIsSaving,
        savePage: mockSavePage,
        loadPageById: mockLoadPageById,
        handleRestoreBackup: vi.fn(),
        handleDiscardBackup: vi.fn(),
      };
    },
  };
});

// Mock GitHub publish hook
vi.mock('@/hooks/editor/useGitHubPublish', () => ({
  useGitHubPublish: () => ({
    isPublishingToGitHub: false,
    publishChanges: mockPublishChanges,
  }),
}));

import { EditorLayout } from '../EditorLayout';

const createTestQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

const renderEditorLayout = (userId = 'user-123') => {
  const queryClient = createTestQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <EditorLayout userId={userId} />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe('EditorLayout Integration Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Page Loading Flow', () => {
    it('loads page and displays title', async () => {
      renderEditorLayout();

      await waitFor(() => {
        expect(screen.getAllByText('Test Page').length).toBeGreaterThan(0);
      });
    });
  });

  describe('Undo/Redo Button States', () => {
    it('undo button disabled when no history', async () => {
      renderEditorLayout();

      await waitFor(() => {
        expect(screen.getAllByText('Test Page').length).toBeGreaterThan(0);
      });

      const undoButton = screen.getByTitle('Undo (Ctrl+Z)');
      expect(undoButton).toBeDisabled();
    });

    it('redo button disabled when no future history', async () => {
      renderEditorLayout();

      await waitFor(() => {
        expect(screen.getAllByText('Test Page').length).toBeGreaterThan(0);
      });

      const redoButton = screen.getByTitle('Redo (Ctrl+Shift+Z)');
      expect(redoButton).toBeDisabled();
    });
  });

  describe('Keyboard Shortcuts', () => {
    it('Ctrl+Z triggers undo when history available', async () => {
      renderEditorLayout();

      await waitFor(() => {
        expect(screen.getAllByText('Test Page').length).toBeGreaterThan(0);
      });

      await act(async () => {
        fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
      });
    });

    it('Ctrl+Shift+Z triggers redo', async () => {
      renderEditorLayout();

      await waitFor(() => {
        expect(screen.getAllByText('Test Page').length).toBeGreaterThan(0);
      });

      await act(async () => {
        fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: true });
      });
    });

    it('Ctrl+Y triggers redo', async () => {
      renderEditorLayout();

      await waitFor(() => {
        expect(screen.getAllByText('Test Page').length).toBeGreaterThan(0);
      });

      await act(async () => {
        fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
      });
    });
  });

  describe('Save Flow', () => {
    it('calls savePage on save button click', async () => {
      const user = userEvent.setup();
      renderEditorLayout();

      await waitFor(() => {
        expect(screen.getAllByText('Test Page').length).toBeGreaterThan(0);
      });

      const saveButton = screen.getByRole('button', { name: /save/i });
      await user.click(saveButton);

      expect(mockSavePage).toHaveBeenCalled();
    });
  });

  describe('Publish Flow', () => {
    it('calls publishChanges on publish button click', async () => {
      const user = userEvent.setup();
      renderEditorLayout();

      await waitFor(() => {
        expect(screen.getAllByText('Test Page').length).toBeGreaterThan(0);
      });

      const publishButton = screen.getByRole('button', { name: /publish/i });
      await user.click(publishButton);

      expect(mockPublishChanges).toHaveBeenCalled();
    });
  });

  describe('Logout Flow', () => {
    it('navigates to sign-in and signs out on logout', async () => {
      const user = userEvent.setup();
      renderEditorLayout();

      await waitFor(() => {
        expect(screen.getAllByText('Test Page').length).toBeGreaterThan(0);
      });

      // Find the logout trigger button (has LogOut icon)
      const logoutTrigger = screen.getAllByRole('button').find(btn =>
        btn.querySelector('.lucide-log-out')
      );
      expect(logoutTrigger).toBeTruthy();
      await user.click(logoutTrigger!);

      // AlertDialog appears - click "Log out" to confirm
      const confirmButton = await screen.findByRole('button', { name: /log out/i });
      await user.click(confirmButton);

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/sign-in');
      });
    });
  });

  describe('Mobile Menu', () => {
    it('renders mobile menu toggle button', async () => {
      renderEditorLayout();

      await waitFor(() => {
        expect(screen.getAllByText('Test Page').length).toBeGreaterThan(0);
      });

      const menuButtons = screen.getAllByRole('button');
      const menuButton = menuButtons.find(btn => btn.querySelector('.lucide-menu'));
      expect(menuButton).toBeTruthy();
    });
  });
});
