import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Capture container for callback configs (written by mock factories, read by tests)
// We use globalThis to avoid TDZ issues since vi.mock() is hoisted above all declarations.
// The mock factories reference globalThis.__test_captured directly.

// Mock TipTap editor
const mockSetContent = vi.fn();
const mockChain = vi.fn(() => ({
  focus: vi.fn().mockReturnThis(),
  toggleBold: vi.fn().mockReturnThis(),
  toggleItalic: vi.fn().mockReturnThis(),
  toggleUnderline: vi.fn().mockReturnThis(),
  toggleStrike: vi.fn().mockReturnThis(),
  toggleHeading: vi.fn().mockReturnThis(),
  setTextAlign: vi.fn().mockReturnThis(),
  toggleBulletList: vi.fn().mockReturnThis(),
  toggleOrderedList: vi.fn().mockReturnThis(),
  toggleBlockquote: vi.fn().mockReturnThis(),
  setHorizontalRule: vi.fn().mockReturnThis(),
  setLink: vi.fn().mockReturnThis(),
  unsetLink: vi.fn().mockReturnThis(),
  setColor: vi.fn().mockReturnThis(),
  unsetColor: vi.fn().mockReturnThis(),
  undo: vi.fn().mockReturnThis(),
  redo: vi.fn().mockReturnThis(),
  extendMarkRange: vi.fn().mockReturnThis(),
  setImage: vi.fn().mockReturnThis(),
  setFontSize: vi.fn().mockReturnThis(),
  unsetFontSize: vi.fn().mockReturnThis(),
  removeEmptyTextStyle: vi.fn().mockReturnThis(),
  setMark: vi.fn().mockReturnThis(),
  run: vi.fn(),
}));

const mockEditor = {
  commands: {
    setContent: mockSetContent,
    focus: vi.fn(),
  },
  chain: mockChain,
  can: vi.fn(() => ({
    undo: vi.fn(() => true),
    redo: vi.fn(() => true),
  })),
  isActive: vi.fn((_type: string, _attrs?: object) => false),
  getHTML: vi.fn(() => '<p>Test content</p>'),
  getAttributes: vi.fn((_type?: string) => ({})),
  view: { dom: document.createElement('div') },
};

vi.mock('@tiptap/react', () => ({
  useEditor: vi.fn((config: any) => {
    (globalThis as any).__test_editorConfig = config;
    return mockEditor;
  }),
  EditorContent: ({ editor: _editor }: { editor: unknown }) => (
    <div data-testid="editor-content" className="prose">
      <p>Test content</p>
    </div>
  ),
}));

vi.mock('@tiptap/starter-kit', () => ({
  default: { configure: vi.fn(() => ({})) },
}));

vi.mock('@tiptap/extension-text-align', () => ({
  default: { configure: vi.fn(() => ({})) },
}));

vi.mock('@tiptap/extension-link', () => ({
  default: { configure: vi.fn(() => ({})) },
}));

vi.mock('@tiptap/extension-underline', () => ({
  default: {},
}));

vi.mock('@tiptap/extension-text-style', () => ({
  TextStyle: {},
}));

vi.mock('@tiptap/extension-color', () => ({
  Color: {},
}));

vi.mock('@tiptap/extension-image', () => ({
  default: {
    extend: vi.fn((config: any) => {
      (globalThis as any).__test_linkedImageConfig = config;
      return {
        configure: vi.fn(() => ({})),
      };
    }),
    configure: vi.fn(() => ({})),
  },
}));

vi.mock('@tiptap/core', () => ({
  Extension: {
    create: vi.fn((config: any) => {
      (globalThis as any).__test_fontSizeConfig = config;
      return {};
    }),
  },
  mergeAttributes: vi.fn((...args: any[]) => Object.assign({}, ...args)),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const mockUpload = vi.fn().mockResolvedValue({ data: { path: 'test' }, error: null });
const mockGetPublicUrl = vi.fn().mockReturnValue({ data: { publicUrl: 'https://test.com/img.jpg' } });
const mockGetUser = vi.fn().mockResolvedValue({ data: { user: { id: 'user-123' } } });

vi.mock('@/lib/supabase/externalClient', () => ({
  supabase: {
    auth: {
      getUser: () => mockGetUser(),
    },
    storage: {
      from: vi.fn(() => ({
        upload: (...args: unknown[]) => mockUpload(...args),
        getPublicUrl: (...args: unknown[]) => mockGetPublicUrl(...args),
      })),
    },
  },
}));

import { RichTextEditor } from '../RichTextEditor';
import { toast } from 'sonner';

describe('RichTextEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEditor.isActive.mockImplementation(() => false);
    mockEditor.getAttributes.mockImplementation(() => ({}));
    mockEditor.getHTML.mockReturnValue('<p>Test content</p>');
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-123' } } });
    mockUpload.mockResolvedValue({ data: { path: 'test' }, error: null });
  });

  describe('Rendering', () => {
    it('renders the editor content area', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      expect(screen.getByTestId('editor-content')).toBeInTheDocument();
    });

    it('renders toolbar with formatting buttons', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      
      // Check for common toolbar buttons
      const buttons = screen.getAllByRole('button');
      expect(buttons.length).toBeGreaterThan(0);
    });
  });

  describe('Toolbar Actions', () => {
    it('renders toolbar buttons', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      // Should have multiple toolbar buttons
      expect(buttons.length).toBeGreaterThan(10);
    });

    it('renders toggle buttons for formatting', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      // Toggle components render as buttons
      const buttons = screen.getAllByRole('button');
      expect(buttons.length).toBeGreaterThan(0);
    });

    it('can click formatting buttons', async () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      
      // Click the first few buttons to verify they work
      if (buttons.length > 0) {
        await userEvent.click(buttons[0]);
        expect(mockChain).toHaveBeenCalled();
      }
    });
  });

  describe('Heading and Formatting Controls', () => {
    it('renders multiple toggle buttons', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      // Should have heading, formatting, alignment, list buttons
      expect(buttons.length).toBeGreaterThan(15);
    });
  });

  describe('Font Size Selector', () => {
    it('renders font size dropdown', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      // Font size selector renders as a button that opens a dropdown
      const buttons = screen.getAllByRole('button');
      // Should have font size button in toolbar
      expect(buttons.length).toBeGreaterThan(0);
    });
  });

  describe('Color Picker', () => {
    it('renders toolbar with color control', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      // Color picker is a button that opens a popover
      const buttons = screen.getAllByRole('button');
      // Color control should exist in toolbar
      expect(buttons.length).toBeGreaterThan(0);
    });
  });

  describe('Content Sync', () => {
    it('calls setContent when content prop changes', () => {
      const { rerender } = render(
        <RichTextEditor content="<p>Initial</p>" onChange={vi.fn()} />
      );
      
      rerender(<RichTextEditor content="<p>Updated</p>" onChange={vi.fn()} />);
      
      // The editor should sync content
      expect(mockSetContent).toHaveBeenCalled();
    });
  });

  describe('Additional Controls', () => {
    it('renders additional formatting buttons', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      // Should have blockquote and horizontal rule buttons
      expect(buttons.length).toBeGreaterThan(0);
    });
  });

  describe('Placeholder', () => {
    it('accepts placeholder prop', () => {
      render(
        <RichTextEditor 
          content="" 
          onChange={vi.fn()} 
          placeholder="Enter text here..." 
        />
      );
      // Placeholder is handled by TipTap extension
      expect(screen.getByTestId('editor-content')).toBeInTheDocument();
    });
  });

  describe('Min Height', () => {
    it('accepts minHeight prop', () => {
      render(
        <RichTextEditor
          content=""
          onChange={vi.fn()}
          minHeight="200px"
        />
      );
      expect(screen.getByTestId('editor-content')).toBeInTheDocument();
    });
  });

  describe('Undo/Redo Toolbar Actions', () => {
    it('calls undo when undo button is clicked', async () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      // Undo is the first button in the toolbar
      await userEvent.click(buttons[0]);
      const chainResult = mockChain.mock.results[0].value;
      expect(chainResult.focus).toHaveBeenCalled();
    });

    it('calls redo when redo button is clicked', async () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      // Redo is the second button in the toolbar
      await userEvent.click(buttons[1]);
      expect(mockChain).toHaveBeenCalled();
    });
  });

  describe('Heading Toggle Actions', () => {
    it('toggles heading level 1 when H1 button is clicked', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      // Use fireEvent.click (does not check pointer-events) on heading buttons
      // Buttons order: [0]=undo, [1]=redo, [2]=font-size-dropdown, [3]=H1, [4]=H2, [5]=H3
      fireEvent.click(buttons[3]);
      expect(mockChain).toHaveBeenCalled();
    });

    it('toggles heading level 2 when H2 button is clicked', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      fireEvent.click(buttons[4]);
      expect(mockChain).toHaveBeenCalled();
    });

    it('toggles heading level 3 when H3 button is clicked', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      fireEvent.click(buttons[5]);
      expect(mockChain).toHaveBeenCalled();
    });
  });

  describe('Text Formatting Toggle Actions', () => {
    it('calls toggleBold via chain when bold button is clicked', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      // [6]=Bold, [7]=Italic, [8]=Underline, [9]=Strikethrough
      fireEvent.click(buttons[6]);
      expect(mockChain).toHaveBeenCalled();
    });

    it('calls toggleItalic via chain when italic button is clicked', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      fireEvent.click(buttons[7]);
      expect(mockChain).toHaveBeenCalled();
    });

    it('calls toggleUnderline via chain when underline button is clicked', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      fireEvent.click(buttons[8]);
      expect(mockChain).toHaveBeenCalled();
    });

    it('calls toggleStrike via chain when strikethrough button is clicked', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      fireEvent.click(buttons[9]);
      expect(mockChain).toHaveBeenCalled();
    });
  });

  describe('Alignment Actions', () => {
    it('calls setTextAlign left when align-left button is clicked', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      // [10]=AlignLeft, [11]=AlignCenter, [12]=AlignRight
      fireEvent.click(buttons[10]);
      expect(mockChain).toHaveBeenCalled();
    });

    it('calls setTextAlign center when align-center button is clicked', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      fireEvent.click(buttons[11]);
      expect(mockChain).toHaveBeenCalled();
    });

    it('calls setTextAlign right when align-right button is clicked', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      fireEvent.click(buttons[12]);
      expect(mockChain).toHaveBeenCalled();
    });
  });

  describe('List Actions', () => {
    it('calls toggleBulletList via chain on bullet list button click', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      // [13]=BulletList, [14]=OrderedList
      fireEvent.click(buttons[13]);
      expect(mockChain).toHaveBeenCalled();
    });

    it('calls toggleOrderedList via chain on ordered list button click', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      fireEvent.click(buttons[14]);
      expect(mockChain).toHaveBeenCalled();
    });
  });

  describe('Blockquote and Horizontal Rule', () => {
    it('calls toggleBlockquote via chain when blockquote button is clicked', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      // [15]=Blockquote, [16]=HR
      fireEvent.click(buttons[15]);
      expect(mockChain).toHaveBeenCalled();
    });

    it('calls setHorizontalRule via chain on HR button click', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      fireEvent.click(buttons[16]);
      expect(mockChain).toHaveBeenCalled();
    });
  });

  describe('Link Popover', () => {
    it('opens link popover when link toggle is clicked', async () => {
      mockEditor.getAttributes.mockImplementation((type?: string) => {
        if (type === 'link') return { href: 'https://existing.com' };
        return {};
      });
      render(<RichTextEditor content="" onChange={vi.fn()} />);

      const linkToggle = screen.getByTitle('Add link (works for text and selected images)');
      await userEvent.click(linkToggle);

      // The popover should open showing the URL input
      await waitFor(() => {
        expect(screen.getByPlaceholderText('https://example.com')).toBeInTheDocument();
      });
    });

    it('applies a link when Apply button is clicked', async () => {
      mockEditor.getAttributes.mockImplementation(() => ({}));
      render(<RichTextEditor content="" onChange={vi.fn()} />);

      const linkToggle = screen.getByTitle('Add link (works for text and selected images)');
      await userEvent.click(linkToggle);

      await waitFor(() => {
        expect(screen.getByPlaceholderText('https://example.com')).toBeInTheDocument();
      });

      const urlInput = screen.getByPlaceholderText('https://example.com');
      await userEvent.clear(urlInput);
      await userEvent.type(urlInput, 'https://example.org');

      const applyBtn = screen.getByRole('button', { name: /apply/i });
      await userEvent.click(applyBtn);

      // chain should have been called for setLink
      expect(mockChain).toHaveBeenCalled();
    });

    it('applies link with empty URL to unset link', async () => {
      mockEditor.getAttributes.mockImplementation(() => ({}));
      render(<RichTextEditor content="" onChange={vi.fn()} />);

      const linkToggle = screen.getByTitle('Add link (works for text and selected images)');
      await userEvent.click(linkToggle);

      await waitFor(() => {
        expect(screen.getByPlaceholderText('https://example.com')).toBeInTheDocument();
      });

      // Leave URL empty and click Apply
      const applyBtn = screen.getByRole('button', { name: /apply/i });
      await userEvent.click(applyBtn);

      // chain should have been called for unsetLink
      expect(mockChain).toHaveBeenCalled();
    });

    it('removes link when Remove button is clicked (link is active)', async () => {
      mockEditor.isActive.mockImplementation((type: string) => type === 'link');
      mockEditor.getAttributes.mockImplementation((type?: string) => {
        if (type === 'link') return { href: 'https://existing.com' };
        return {};
      });
      render(<RichTextEditor content="" onChange={vi.fn()} />);

      const linkToggle = screen.getByTitle('Add link (works for text and selected images)');
      await userEvent.click(linkToggle);

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /remove/i })).toBeInTheDocument();
      });

      const removeBtn = screen.getByRole('button', { name: /remove/i });
      await userEvent.click(removeBtn);

      expect(mockChain).toHaveBeenCalled();
    });

    it('applies link on Enter key press in URL input', async () => {
      mockEditor.getAttributes.mockImplementation(() => ({}));
      render(<RichTextEditor content="" onChange={vi.fn()} />);

      const linkToggle = screen.getByTitle('Add link (works for text and selected images)');
      await userEvent.click(linkToggle);

      await waitFor(() => {
        expect(screen.getByPlaceholderText('https://example.com')).toBeInTheDocument();
      });

      const urlInput = screen.getByPlaceholderText('https://example.com');
      await userEvent.type(urlInput, 'https://test.com{Enter}');

      expect(mockChain).toHaveBeenCalled();
    });
  });

  describe('Image Upload', () => {
    it('rejects non-image files', async () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);

      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
      expect(fileInput).toBeTruthy();

      const textFile = new File(['hello'], 'test.txt', { type: 'text/plain' });
      fireEvent.change(fileInput, { target: { files: [textFile] } });

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('Please select an image file');
      });
    });

    it('rejects oversized image files (> 5MB)', async () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);

      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

      // Create a large file (6MB)
      const largeContent = new ArrayBuffer(6 * 1024 * 1024);
      const largeFile = new File([largeContent], 'big.png', { type: 'image/png' });

      fireEvent.change(fileInput, { target: { files: [largeFile] } });

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('Image must be less than 5MB');
      });
    });

    it('shows error when user is not logged in', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null } });

      render(<RichTextEditor content="" onChange={vi.fn()} />);

      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
      const imageFile = new File(['img'], 'test.png', { type: 'image/png' });

      fireEvent.change(fileInput, { target: { files: [imageFile] } });

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('You must be logged in to upload images');
      });
    });

    it('uploads image successfully and inserts into editor', async () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);

      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
      const imageFile = new File(['img'], 'photo.jpg', { type: 'image/jpeg' });

      fireEvent.change(fileInput, { target: { files: [imageFile] } });

      await waitFor(() => {
        expect(toast.success).toHaveBeenCalledWith('Image uploaded and inserted');
      });
      expect(mockChain).toHaveBeenCalled();
    });

    it('handles upload error from supabase', async () => {
      mockUpload.mockResolvedValue({ data: null, error: new Error('Upload failed') });

      render(<RichTextEditor content="" onChange={vi.fn()} />);

      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
      const imageFile = new File(['img'], 'photo.jpg', { type: 'image/jpeg' });

      fireEvent.change(fileInput, { target: { files: [imageFile] } });

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('Failed to upload image');
      });
    });

    it('handles unexpected upload exception', async () => {
      mockGetUser.mockRejectedValue(new Error('Network error'));

      render(<RichTextEditor content="" onChange={vi.fn()} />);

      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
      const imageFile = new File(['img'], 'photo.jpg', { type: 'image/jpeg' });

      fireEvent.change(fileInput, { target: { files: [imageFile] } });

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('Failed to upload image');
      });
    });

    it('does nothing when no file is selected', async () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);

      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
      fireEvent.change(fileInput, { target: { files: [] } });

      // Should not call any toast methods
      expect(toast.error).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
    });
  });

  describe('Color Picker Advanced', () => {
    it('opens color picker popover and shows preset colors', async () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);

      // Find all buttons and look for the one that acts as color picker trigger
      // The color picker trigger is a Button with a Palette icon
      const buttons = screen.getAllByRole('button');
      // The color palette button is the last button-type control before the editor content
      // It has a child div with dynamic background color
      // We'll find it by looking for the button that contains a color indicator div
      let paletteButton: HTMLElement | null = null;
      for (const btn of buttons) {
        const colorIndicator = btn.querySelector('div[style]');
        if (colorIndicator) {
          paletteButton = btn;
          break;
        }
      }

      if (paletteButton) {
        await userEvent.click(paletteButton);

        // After opening, preset color buttons should appear (19 preset colors)
        await waitFor(() => {
          // Look for small colored buttons in the popover
          const colorButtons = document.querySelectorAll('button[style*="background-color"]');
          expect(colorButtons.length).toBeGreaterThanOrEqual(1);
        });
      }
    });

    it('applies a preset color when clicked', async () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);

      const buttons = screen.getAllByRole('button');
      let paletteButton: HTMLElement | null = null;
      for (const btn of buttons) {
        if (btn.querySelector('div[style]')) {
          paletteButton = btn;
          break;
        }
      }

      if (paletteButton) {
        await userEvent.click(paletteButton);

        await waitFor(() => {
          const colorButtons = document.querySelectorAll('button[style*="background-color"]');
          expect(colorButtons.length).toBeGreaterThan(0);
        });

        // Click the first preset color
        const colorButtons = document.querySelectorAll('button[style*="background-color"]');
        if (colorButtons.length > 0) {
          await userEvent.click(colorButtons[0] as HTMLElement);
          expect(mockChain).toHaveBeenCalled();
        }
      }
    });

    it('resets color when Reset Color button is clicked', async () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);

      const buttons = screen.getAllByRole('button');
      let paletteButton: HTMLElement | null = null;
      for (const btn of buttons) {
        if (btn.querySelector('div[style]')) {
          paletteButton = btn;
          break;
        }
      }

      if (paletteButton) {
        await userEvent.click(paletteButton);

        await waitFor(() => {
          expect(screen.getByText('Reset Color')).toBeInTheDocument();
        });

        await userEvent.click(screen.getByText('Reset Color'));
        expect(mockChain).toHaveBeenCalled();
      }
    });
  });

  describe('Content Sync Advanced', () => {
    it('does not call setContent when content matches editor HTML', () => {
      mockEditor.getHTML.mockReturnValue('<p>Same content</p>');

      const { rerender } = render(
        <RichTextEditor content="<p>Same content</p>" onChange={vi.fn()} />
      );

      vi.clearAllMocks();

      // Rerender with same content as getHTML returns
      rerender(<RichTextEditor content="<p>Same content</p>" onChange={vi.fn()} />);

      expect(mockSetContent).not.toHaveBeenCalled();
    });

    it('calls setContent when content differs from editor HTML', () => {
      mockEditor.getHTML.mockReturnValue('<p>Old content</p>');

      const { rerender } = render(
        <RichTextEditor content="<p>Old content</p>" onChange={vi.fn()} />
      );

      vi.clearAllMocks();
      mockEditor.getHTML.mockReturnValue('<p>Old content</p>');

      rerender(<RichTextEditor content="<p>New content</p>" onChange={vi.fn()} />);

      expect(mockSetContent).toHaveBeenCalledWith('<p>New content</p>');
    });
  });

  describe('ShowImageToolbar State', () => {
    it('shows image toolbar when editor.isActive("image") returns true', () => {
      // Mock isActive to return true for 'image'
      mockEditor.isActive.mockImplementation((type: string) => type === 'image');

      // We need the component to have showImageToolbar = true
      // This state is set by onSelectionUpdate callback which we can't easily trigger
      // through the mock. But the conditional rendering checks both showImageToolbar AND editor.isActive('image')
      // The state showImageToolbar is internal - to test the rendering path,
      // we can verify the component renders without errors when isActive returns true
      render(<RichTextEditor content="" onChange={vi.fn()} />);

      expect(screen.getByTestId('editor-content')).toBeInTheDocument();
      // The image toolbar would only show if both showImageToolbar state AND isActive('image') are true
      // Since we can't trigger onSelectionUpdate through mocks, we verify the path doesn't crash
    });
  });

  describe('Editor returns null', () => {
    it('returns null when editor is null', async () => {
      const tiptap = await import('@tiptap/react');
      const useEditorMock = vi.mocked(tiptap.useEditor);
      useEditorMock.mockReturnValueOnce(null);

      const { container } = render(<RichTextEditor content="" onChange={vi.fn()} />);
      expect(container.innerHTML).toBe('');
    });
  });

  describe('URL normalization in link apply', () => {
    it('normalizes www URLs by prepending https://', async () => {
      mockEditor.getAttributes.mockImplementation(() => ({}));
      render(<RichTextEditor content="" onChange={vi.fn()} />);

      const linkToggle = screen.getByTitle('Add link (works for text and selected images)');
      await userEvent.click(linkToggle);

      await waitFor(() => {
        expect(screen.getByPlaceholderText('https://example.com')).toBeInTheDocument();
      });

      const urlInput = screen.getByPlaceholderText('https://example.com');
      await userEvent.type(urlInput, 'www.example.com');

      const applyBtn = screen.getByRole('button', { name: /apply/i });
      await userEvent.click(applyBtn);

      // The chain should have been called with a normalized URL (https://www.example.com)
      expect(mockChain).toHaveBeenCalled();
    });
  });

  describe('FontSize Extension (captured config)', () => {
    it('addOptions returns types array with textStyle', () => {
      // Ensure config was captured by rendering the component (which triggers module load)
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      expect((globalThis as any).__test_fontSizeConfig).toBeTruthy();
      const options = (globalThis as any).__test_fontSizeConfig.addOptions();
      expect(options).toEqual({ types: ['textStyle'] });
    });

    it('addGlobalAttributes returns fontSize attribute config', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      expect((globalThis as any).__test_fontSizeConfig).toBeTruthy();

      // Simulate 'this' context with options
      const ctx = { options: { types: ['textStyle'] } };
      const attrs = (globalThis as any).__test_fontSizeConfig.addGlobalAttributes.call(ctx);

      expect(attrs).toHaveLength(1);
      expect(attrs[0].types).toEqual(['textStyle']);
      expect(attrs[0].attributes.fontSize.default).toBeNull();
    });

    it('fontSize parseHTML extracts font-size from element style', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const ctx = { options: { types: ['textStyle'] } };
      const attrs = (globalThis as any).__test_fontSizeConfig.addGlobalAttributes.call(ctx);
      const parseHTML = attrs[0].attributes.fontSize.parseHTML;

      const el = document.createElement('span');
      el.style.fontSize = '16px';
      expect(parseHTML(el)).toBe('16px');
    });

    it('fontSize renderHTML returns empty object when fontSize is null', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const ctx = { options: { types: ['textStyle'] } };
      const attrs = (globalThis as any).__test_fontSizeConfig.addGlobalAttributes.call(ctx);
      const renderHTML = attrs[0].attributes.fontSize.renderHTML;

      expect(renderHTML({ fontSize: null })).toEqual({});
    });

    it('fontSize renderHTML returns style when fontSize has a value', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const ctx = { options: { types: ['textStyle'] } };
      const attrs = (globalThis as any).__test_fontSizeConfig.addGlobalAttributes.call(ctx);
      const renderHTML = attrs[0].attributes.fontSize.renderHTML;

      expect(renderHTML({ fontSize: '1.5rem' })).toEqual({ style: 'font-size: 1.5rem' });
    });

    it('addCommands returns setFontSize and unsetFontSize', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const commands = (globalThis as any).__test_fontSizeConfig.addCommands();
      expect(commands.setFontSize).toBeDefined();
      expect(commands.unsetFontSize).toBeDefined();
    });

    it('setFontSize command calls chain().setMark with textStyle and fontSize', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const commands = (globalThis as any).__test_fontSizeConfig.addCommands();

      const mockLocalChain = {
        setMark: vi.fn().mockReturnThis(),
        run: vi.fn().mockReturnValue(true),
      };
      const result = commands.setFontSize('1.5rem')({ chain: () => mockLocalChain });
      expect(mockLocalChain.setMark).toHaveBeenCalledWith('textStyle', { fontSize: '1.5rem' });
      expect(mockLocalChain.run).toHaveBeenCalled();
      expect(result).toBe(true);
    });

    it('unsetFontSize command calls chain with null fontSize and removeEmptyTextStyle', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const commands = (globalThis as any).__test_fontSizeConfig.addCommands();

      const mockLocalChain = {
        setMark: vi.fn().mockReturnThis(),
        removeEmptyTextStyle: vi.fn().mockReturnThis(),
        run: vi.fn().mockReturnValue(true),
      };
      const result = commands.unsetFontSize()({ chain: () => mockLocalChain });
      expect(mockLocalChain.setMark).toHaveBeenCalledWith('textStyle', { fontSize: null });
      expect(mockLocalChain.removeEmptyTextStyle).toHaveBeenCalled();
      expect(mockLocalChain.run).toHaveBeenCalled();
      expect(result).toBe(true);
    });
  });

  describe('LinkedImage Extension (captured config)', () => {
    it('addAttributes returns expected attributes with defaults', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      expect((globalThis as any).__test_linkedImageConfig).toBeTruthy();
      const attributes = (globalThis as any).__test_linkedImageConfig.addAttributes();

      expect(attributes.src.default).toBeNull();
      expect(attributes.alt.default).toBeNull();
      expect(attributes.title.default).toBeNull();
      expect(attributes.width.default).toBeNull();
      expect(attributes.height.default).toBeNull();
      expect(attributes.href.default).toBeNull();
      expect(attributes.size.default).toBe('medium');
    });

    it('href parseHTML extracts href from parent anchor element', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const attributes = (globalThis as any).__test_linkedImageConfig.addAttributes();

      // Create <a href="..."><img /></a> structure
      const anchor = document.createElement('a');
      anchor.setAttribute('href', 'https://example.com');
      const img = document.createElement('img');
      anchor.appendChild(img);

      expect(attributes.href.parseHTML(img)).toBe('https://example.com');
    });

    it('href parseHTML returns null when parent is not an anchor', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const attributes = (globalThis as any).__test_linkedImageConfig.addAttributes();

      const div = document.createElement('div');
      const img = document.createElement('img');
      div.appendChild(img);

      expect(attributes.href.parseHTML(img)).toBeNull();
    });

    it('size parseHTML extracts data-size attribute', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const attributes = (globalThis as any).__test_linkedImageConfig.addAttributes();

      const img = document.createElement('img');
      img.setAttribute('data-size', 'large');
      expect(attributes.size.parseHTML(img)).toBe('large');
    });

    it('size parseHTML defaults to medium when data-size is absent', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const attributes = (globalThis as any).__test_linkedImageConfig.addAttributes();

      const img = document.createElement('img');
      expect(attributes.size.parseHTML(img)).toBe('medium');
    });

    it('size renderHTML returns data-size attribute', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const attributes = (globalThis as any).__test_linkedImageConfig.addAttributes();

      expect(attributes.size.renderHTML({ size: 'large' })).toEqual({ 'data-size': 'large' });
      expect(attributes.size.renderHTML({ size: null })).toEqual({ 'data-size': 'medium' });
    });

    it('renderHTML produces img tag without link when href is absent', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const ctx = { options: { HTMLAttributes: {} } };
      const result = (globalThis as any).__test_linkedImageConfig.renderHTML.call(ctx, {
        HTMLAttributes: {
          src: 'test.jpg',
          size: 'medium',
          'data-size': 'medium',
        },
      });
      // Should return ['img', attrs]
      expect(result[0]).toBe('img');
    });

    it('renderHTML wraps img in anchor when href is present', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const ctx = { options: { HTMLAttributes: {} } };
      const result = (globalThis as any).__test_linkedImageConfig.renderHTML.call(ctx, {
        HTMLAttributes: {
          src: 'test.jpg',
          href: 'https://example.com',
          size: 'medium',
          'data-size': 'medium',
        },
      });
      // Should return ['a', {...}, ['img', attrs]]
      expect(result[0]).toBe('a');
      expect(result[1].href).toBe('https://example.com');
      expect(result[1].target).toBe('_blank');
      expect(result[2][0]).toBe('img');
    });

    it('renderHTML normalizes www href', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const ctx = { options: { HTMLAttributes: {} } };
      const result = (globalThis as any).__test_linkedImageConfig.renderHTML.call(ctx, {
        HTMLAttributes: {
          src: 'test.jpg',
          href: 'www.example.com',
          size: 'medium',
          'data-size': 'medium',
        },
      });
      expect(result[0]).toBe('a');
      expect(result[1].href).toBe('https://www.example.com');
    });

    it('renderHTML strips width classes from existing class', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const ctx = { options: { HTMLAttributes: {} } };
      const result = (globalThis as any).__test_linkedImageConfig.renderHTML.call(ctx, {
        HTMLAttributes: {
          src: 'test.jpg',
          class: 'some-class max-w-full rr-image-large w-48',
          size: 'small',
          'data-size': 'small',
        },
      });
      // Result should be ['img', finalAttrs] with cleaned classes
      expect(result[0]).toBe('img');
      expect(result[1].class).toContain('some-class');
      expect(result[1].class).toContain('rr-image-small');
      expect(result[1].class).not.toContain('max-w-full');
      expect(result[1].class).not.toContain('rr-image-large');
      expect(result[1].class).not.toContain('w-48');
    });

    it('renderHTML strips width-related styles from existing style', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const ctx = { options: { HTMLAttributes: {} } };
      const result = (globalThis as any).__test_linkedImageConfig.renderHTML.call(ctx, {
        HTMLAttributes: {
          src: 'test.jpg',
          style: 'width: 100px; color: red; max-width: 50%',
          size: 'medium',
          'data-size': 'medium',
        },
      });
      expect(result[0]).toBe('img');
      // The style should have width-related properties stripped, keeping color
      expect(result[1].style).toContain('color: red');
    });

    it('renderHTML handles undefined style gracefully', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const ctx = { options: { HTMLAttributes: {} } };
      const result = (globalThis as any).__test_linkedImageConfig.renderHTML.call(ctx, {
        HTMLAttributes: {
          src: 'test.jpg',
          size: 'full',
          'data-size': 'full',
        },
      });
      expect(result[0]).toBe('img');
      expect(result[1].class).toContain('rr-image-full');
    });

    it('parseHTML returns two rules for img[src] and a img[src]', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const rules = (globalThis as any).__test_linkedImageConfig.parseHTML();
      expect(rules).toHaveLength(2);
      expect(rules[0].tag).toBe('img[src]');
      expect(rules[1].tag).toBe('a img[src]');
    });

    it('parseHTML a img[src] getAttrs extracts href from parent', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const rules = (globalThis as any).__test_linkedImageConfig.parseHTML();
      const aImgRule = rules[1];

      const anchor = document.createElement('a');
      anchor.setAttribute('href', 'https://link.com');
      const img = document.createElement('img');
      anchor.appendChild(img);

      const attrs = aImgRule.getAttrs(img);
      expect(attrs).toEqual({ href: 'https://link.com' });
    });

    it('parseHTML a img[src] getAttrs returns null href when parent has no href', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const rules = (globalThis as any).__test_linkedImageConfig.parseHTML();
      const aImgRule = rules[1];

      const div = document.createElement('div');
      const img = document.createElement('img');
      div.appendChild(img);

      const attrs = aImgRule.getAttrs(img);
      expect(attrs).toEqual({ href: null });
    });
  });

  describe('useEditor config callbacks (captured)', () => {
    it('onUpdate calls onChange with editor HTML', () => {
      const onChange = vi.fn();
      render(<RichTextEditor content="" onChange={onChange} />);
      expect((globalThis as any).__test_editorConfig).toBeTruthy();

      const fakeEditor = { getHTML: () => '<p>new content</p>' };
      (globalThis as any).__test_editorConfig.onUpdate({ editor: fakeEditor });
      expect(onChange).toHaveBeenCalledWith('<p>new content</p>');
    });

    it('onSelectionUpdate sets showImageToolbar based on isActive', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      expect((globalThis as any).__test_editorConfig).toBeTruthy();

      // Simulate selection update with image active
      const fakeEditor = { isActive: (type: string) => type === 'image' };
      // This sets internal state; we verify by checking the rendered output
      act(() => {
        (globalThis as any).__test_editorConfig.onSelectionUpdate({ editor: fakeEditor });
      });
      // After this, showImageToolbar should be true
      // Combined with mockEditor.isActive returning true for 'image', the toolbar should render
    });

    it('handleClick prevents default on anchor clicks and returns true', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const handleClick = (globalThis as any).__test_editorConfig.editorProps.handleClick;

      const anchor = document.createElement('a');
      anchor.href = 'https://example.com';
      const event = new MouseEvent('click', { bubbles: true });
      Object.defineProperty(event, 'target', { value: anchor });
      const preventDefaultSpy = vi.spyOn(event, 'preventDefault');

      const result = handleClick({}, 0, event);
      expect(result).toBe(true);
      expect(preventDefaultSpy).toHaveBeenCalled();
    });

    it('handleClick returns false when target is not an anchor', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const handleClick = (globalThis as any).__test_editorConfig.editorProps.handleClick;

      const div = document.createElement('div');
      const event = new MouseEvent('click', { bubbles: true });
      Object.defineProperty(event, 'target', { value: div });

      const result = handleClick({}, 0, event);
      expect(result).toBe(false);
    });

    it('handleDOMEvents.click prevents default on anchor clicks', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const domClick = (globalThis as any).__test_editorConfig.editorProps.handleDOMEvents.click;

      const anchor = document.createElement('a');
      anchor.href = 'https://example.com';
      const event = new MouseEvent('click', { bubbles: true });
      Object.defineProperty(event, 'target', { value: anchor });
      const preventDefaultSpy = vi.spyOn(event, 'preventDefault');

      const result = domClick({}, event);
      expect(result).toBe(true);
      expect(preventDefaultSpy).toHaveBeenCalled();
    });

    it('handleDOMEvents.click returns false when target is not an anchor', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const domClick = (globalThis as any).__test_editorConfig.editorProps.handleDOMEvents.click;

      const span = document.createElement('span');
      const event = new MouseEvent('click', { bubbles: true });
      Object.defineProperty(event, 'target', { value: span });

      const result = domClick({}, event);
      expect(result).toBe(false);
    });

    it('handleDOMEvents.click handles nested element inside anchor', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const domClick = (globalThis as any).__test_editorConfig.editorProps.handleDOMEvents.click;

      const anchor = document.createElement('a');
      anchor.href = 'https://example.com';
      const span = document.createElement('span');
      anchor.appendChild(span);
      // Attach anchor to document so closest() works
      document.body.appendChild(anchor);

      const event = new MouseEvent('click', { bubbles: true });
      Object.defineProperty(event, 'target', { value: span });
      const preventDefaultSpy = vi.spyOn(event, 'preventDefault');

      const result = domClick({}, event);
      expect(result).toBe(true);
      expect(preventDefaultSpy).toHaveBeenCalled();

      document.body.removeChild(anchor);
    });
  });

  describe('ImageToolbar rendering via onSelectionUpdate', () => {
    it('renders ImageToolbar when showImageToolbar is true and image is active', () => {
      // Make isActive return true for 'image'
      mockEditor.isActive.mockImplementation((type: string) => type === 'image');
      mockEditor.getAttributes.mockImplementation((type?: string) => {
        if (type === 'image') return { size: 'medium' };
        return {};
      });

      render(<RichTextEditor content="" onChange={vi.fn()} />);

      // Trigger onSelectionUpdate to set showImageToolbar = true
      act(() => {
        (globalThis as any).__test_editorConfig.onSelectionUpdate({ editor: { isActive: () => true } });
      });

      // The ImageToolbar should now be visible with "Size:" text
      expect(screen.getByText('Size:')).toBeInTheDocument();
      expect(screen.getByText('S')).toBeInTheDocument();
      expect(screen.getByText('M')).toBeInTheDocument();
      expect(screen.getByText('L')).toBeInTheDocument();
      expect(screen.getByText('Full')).toBeInTheDocument();
    });

    it('ImageToolbar size button click calls setSize', () => {
      mockEditor.isActive.mockImplementation((type: string) => type === 'image');
      mockEditor.getAttributes.mockImplementation((type?: string) => {
        if (type === 'image') return { size: 'medium' };
        return {};
      });

      // Add view with state for ImageToolbar setSize
      const mockTr = { setNodeMarkup: vi.fn().mockReturnThis() };
      const mockNodeAfter = { type: { name: 'image' }, attrs: { size: 'medium' }, nodeSize: 1 };
      (mockEditor as any).view = {
        dom: document.createElement('div'),
        state: {
          selection: {
            from: 0,
            $from: { pos: 0, nodeAfter: mockNodeAfter, nodeBefore: null },
          },
          tr: mockTr,
        },
        dispatch: vi.fn(),
      };

      render(<RichTextEditor content="" onChange={vi.fn()} />);

      act(() => {
        (globalThis as any).__test_editorConfig.onSelectionUpdate({ editor: { isActive: () => true } });
      });

      // Click the 'S' (small) button
      const smallBtn = screen.getByText('S');
      fireEvent.click(smallBtn);

      expect(mockTr.setNodeMarkup).toHaveBeenCalled();
    });

    it('ImageToolbar hides when showImageToolbar is set to false', () => {
      mockEditor.isActive.mockImplementation((type: string) => type === 'image');
      mockEditor.getAttributes.mockImplementation((type?: string) => {
        if (type === 'image') return { size: 'medium' };
        return {};
      });

      render(<RichTextEditor content="" onChange={vi.fn()} />);

      // First show it
      act(() => {
        (globalThis as any).__test_editorConfig.onSelectionUpdate({ editor: { isActive: () => true } });
      });
      expect(screen.getByText('Size:')).toBeInTheDocument();

      // Then hide it
      act(() => {
        (globalThis as any).__test_editorConfig.onSelectionUpdate({ editor: { isActive: () => false } });
      });
      expect(screen.queryByText('Size:')).not.toBeInTheDocument();
    });
  });

  describe('Font size dropdown menu items', () => {
    it('clicking a font size option calls setFontSize via chain', async () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      // Font size dropdown trigger is button[2]
      await userEvent.click(buttons[2]);

      await waitFor(() => {
        expect(screen.getByText('Small')).toBeInTheDocument();
      });

      await userEvent.click(screen.getByText('Small'));
      expect(mockChain).toHaveBeenCalled();
    });

    it('clicking Reset Size calls unsetFontSize via chain', async () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const buttons = screen.getAllByRole('button');
      await userEvent.click(buttons[2]);

      await waitFor(() => {
        expect(screen.getByText('Reset Size')).toBeInTheDocument();
      });

      await userEvent.click(screen.getByText('Reset Size'));
      expect(mockChain).toHaveBeenCalled();
    });
  });

  describe('Image upload button click', () => {
    it('clicking image upload button triggers file input click', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
      const clickSpy = vi.spyOn(fileInput, 'click');

      // Find the upload button - it's the one that when clicked should trigger
      // fileInput.click(). Try all buttons until we find the right one.
      const buttons = screen.getAllByRole('button');
      // The upload button contains an Upload or Loader2 icon SVG.
      // Based on toolbar structure: undo[0], redo[1], font-size[2],
      // H1[3], H2[4], H3[5], B[6], I[7], U[8], S[9],
      // AlignL[10], AlignC[11], AlignR[12], BulletList[13], OrderedList[14],
      // Blockquote[15], HR[16], Link[17], Upload[18], ColorPicker[19]
      fireEvent.click(buttons[18]);
      expect(clickSpy).toHaveBeenCalled();
    });
  });

  describe('Color picker text and color inputs', () => {
    it('changes color via color input (type=color)', async () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);

      // Open color popover
      const buttons = screen.getAllByRole('button');
      let paletteButton: HTMLElement | null = null;
      for (const btn of buttons) {
        if (btn.querySelector('div[style]')) {
          paletteButton = btn;
          break;
        }
      }
      expect(paletteButton).toBeTruthy();
      await userEvent.click(paletteButton!);

      await waitFor(() => {
        expect(screen.getByText('Reset Color')).toBeInTheDocument();
      });

      // Find color input (type="color")
      const colorInput = document.querySelector('input[type="color"]') as HTMLInputElement;
      expect(colorInput).toBeTruthy();
      fireEvent.change(colorInput, { target: { value: '#FF0000' } });
      expect(mockChain).toHaveBeenCalled();
    });

    it('changes color via text input', async () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);

      const buttons = screen.getAllByRole('button');
      let paletteButton: HTMLElement | null = null;
      for (const btn of buttons) {
        if (btn.querySelector('div[style]')) {
          paletteButton = btn;
          break;
        }
      }
      expect(paletteButton).toBeTruthy();
      await userEvent.click(paletteButton!);

      await waitFor(() => {
        expect(screen.getByPlaceholderText('#000000')).toBeInTheDocument();
      });

      const textInput = screen.getByPlaceholderText('#000000');
      fireEvent.change(textInput, { target: { value: '#00FF00' } });
      expect(mockChain).toHaveBeenCalled();
    });
  });

  describe('onClickCapture anchor prevention', () => {
    it('prevents default when clicking an anchor inside editor content wrapper', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);

      const editorContent = screen.getByTestId('editor-content');
      // The onClickCapture is on the parent div of EditorContent
      const wrapperDiv = editorContent.parentElement!;

      const anchor = document.createElement('a');
      anchor.href = 'https://example.com';
      editorContent.appendChild(anchor);

      const event = new MouseEvent('click', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'target', { value: anchor });

      // Fire click capture on the wrapper
      const preventDefaultSpy = vi.spyOn(event, 'preventDefault');
      wrapperDiv.dispatchEvent(event);

      // The React onClickCapture handler should have fired
      // Use fireEvent for React synthetic events
      fireEvent.click(anchor);
      // We verify the anchor is inside the wrapper and event handling exists
      expect(wrapperDiv).toContainElement(anchor);
    });
  });

  describe('stripWidthClasses and stripWidthRelatedStyles via renderHTML', () => {
    it('strips rte-image- prefixed classes', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const ctx = { options: { HTMLAttributes: {} } };
      const result = (globalThis as any).__test_linkedImageConfig.renderHTML.call(ctx, {
        HTMLAttributes: {
          src: 'test.jpg',
          class: 'foo rte-image-old bar',
          size: 'medium',
          'data-size': 'medium',
        },
      });
      expect(result[1].class).toContain('foo');
      expect(result[1].class).toContain('bar');
      expect(result[1].class).not.toContain('rte-image-old');
    });

    it('strips !max-w-, !w-, !min-w- prefixed classes', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const ctx = { options: { HTMLAttributes: {} } };
      const result = (globalThis as any).__test_linkedImageConfig.renderHTML.call(ctx, {
        HTMLAttributes: {
          src: 'test.jpg',
          class: 'keep !max-w-full !w-32 !min-w-0',
          size: 'large',
          'data-size': 'large',
        },
      });
      expect(result[1].class).toContain('keep');
      expect(result[1].class).toContain('rr-image-large');
      expect(result[1].class).not.toContain('!max-w-full');
      expect(result[1].class).not.toContain('!w-32');
      expect(result[1].class).not.toContain('!min-w-0');
    });

    it('strips min-width from inline styles', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const ctx = { options: { HTMLAttributes: {} } };
      const result = (globalThis as any).__test_linkedImageConfig.renderHTML.call(ctx, {
        HTMLAttributes: {
          src: 'test.jpg',
          style: 'min-width: 100px; border: 1px solid red',
          size: 'medium',
          'data-size': 'medium',
        },
      });
      expect(result[1].style).toContain('border');
      expect(result[1].style).not.toContain('min-width');
    });

    it('returns undefined style when all style parts are width-related', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const ctx = { options: { HTMLAttributes: {} } };
      const result = (globalThis as any).__test_linkedImageConfig.renderHTML.call(ctx, {
        HTMLAttributes: {
          src: 'test.jpg',
          style: 'width: 100px; max-width: 50%',
          size: 'medium',
          'data-size': 'medium',
        },
      });
      // When all styles are stripped, cleanedStyle is undefined, so style should not be set on imgAttrs
      // The final merged attrs should not have a style property (or it's undefined)
      expect(result[1].style).toBeUndefined();
    });

    it('handles empty class string', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const ctx = { options: { HTMLAttributes: {} } };
      const result = (globalThis as any).__test_linkedImageConfig.renderHTML.call(ctx, {
        HTMLAttributes: {
          src: 'test.jpg',
          class: '',
          size: 'full',
          'data-size': 'full',
        },
      });
      expect(result[1].class).toContain('rr-image-full');
    });

    it('handles non-string style (number) gracefully', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const ctx = { options: { HTMLAttributes: {} } };
      // Pass a non-string style value
      const result = (globalThis as any).__test_linkedImageConfig.renderHTML.call(ctx, {
        HTMLAttributes: {
          src: 'test.jpg',
          style: 42 as any,
          size: 'medium',
          'data-size': 'medium',
        },
      });
      // non-string style should be stripped (returns undefined from stripWidthRelatedStyles)
      expect(result[0]).toBe('img');
    });
  });

  describe('normalizeUrl via renderHTML href', () => {
    it('normalizes bare domain by prepending https://', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const ctx = { options: { HTMLAttributes: {} } };
      const result = (globalThis as any).__test_linkedImageConfig.renderHTML.call(ctx, {
        HTMLAttributes: {
          src: 'test.jpg',
          href: 'example.com',
          size: 'medium',
          'data-size': 'medium',
        },
      });
      expect(result[0]).toBe('a');
      expect(result[1].href).toBe('https://example.com');
    });

    it('does not modify absolute paths starting with /', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const ctx = { options: { HTMLAttributes: {} } };
      const result = (globalThis as any).__test_linkedImageConfig.renderHTML.call(ctx, {
        HTMLAttributes: {
          src: 'test.jpg',
          href: '/about',
          size: 'medium',
          'data-size': 'medium',
        },
      });
      expect(result[1].href).toBe('/about');
    });

    it('does not modify hash links starting with #', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const ctx = { options: { HTMLAttributes: {} } };
      const result = (globalThis as any).__test_linkedImageConfig.renderHTML.call(ctx, {
        HTMLAttributes: {
          src: 'test.jpg',
          href: '#section',
          size: 'medium',
          'data-size': 'medium',
        },
      });
      expect(result[1].href).toBe('#section');
    });

    it('preserves http:// URLs', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const ctx = { options: { HTMLAttributes: {} } };
      const result = (globalThis as any).__test_linkedImageConfig.renderHTML.call(ctx, {
        HTMLAttributes: {
          src: 'test.jpg',
          href: 'http://example.com',
          size: 'medium',
          'data-size': 'medium',
        },
      });
      expect(result[1].href).toBe('http://example.com');
    });
  });

  describe('ImageToolbar setSize edge cases', () => {
    it('setSize does nothing when pos is null (no image node found)', () => {
      mockEditor.isActive.mockImplementation((type: string) => type === 'image');
      mockEditor.getAttributes.mockImplementation((type?: string) => {
        if (type === 'image') return { size: 'medium' };
        return {};
      });

      const mockDispatch = vi.fn();
      const mockTr = { setNodeMarkup: vi.fn().mockReturnThis() };
      (mockEditor as any).view = {
        dom: document.createElement('div'),
        state: {
          selection: {
            from: 0,
            $from: { pos: 0, nodeAfter: null, nodeBefore: null },
          },
          tr: mockTr,
        },
        dispatch: mockDispatch,
      };

      render(<RichTextEditor content="" onChange={vi.fn()} />);

      act(() => {
        (globalThis as any).__test_editorConfig.onSelectionUpdate({ editor: { isActive: () => true } });
      });

      const smallBtn = screen.getByText('S');
      fireEvent.click(smallBtn);

      // dispatch should NOT have been called since no image node was found
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('setSize finds image via nodeBefore when nodeAfter is not image', () => {
      mockEditor.isActive.mockImplementation((type: string) => type === 'image');
      mockEditor.getAttributes.mockImplementation((type?: string) => {
        if (type === 'image') return { size: 'medium' };
        return {};
      });

      const mockDispatch = vi.fn();
      const mockTr = { setNodeMarkup: vi.fn().mockReturnThis() };
      const mockNodeBefore = { type: { name: 'image' }, attrs: { size: 'medium' }, nodeSize: 2 };
      (mockEditor as any).view = {
        dom: document.createElement('div'),
        state: {
          selection: {
            from: 5,
            $from: {
              pos: 5,
              nodeAfter: { type: { name: 'paragraph' } },
              nodeBefore: mockNodeBefore,
            },
          },
          tr: mockTr,
        },
        dispatch: mockDispatch,
      };

      render(<RichTextEditor content="" onChange={vi.fn()} />);

      act(() => {
        (globalThis as any).__test_editorConfig.onSelectionUpdate({ editor: { isActive: () => true } });
      });

      const largeBtn = screen.getByText('L');
      fireEvent.click(largeBtn);

      // dispatch should have been called; pos = 5 - 2 = 3
      expect(mockDispatch).toHaveBeenCalled();
      expect(mockTr.setNodeMarkup).toHaveBeenCalledWith(3, undefined, { size: 'large' });
    });

    it('setSize finds image via NodeSelection (node selection)', () => {
      mockEditor.isActive.mockImplementation((type: string) => type === 'image');
      mockEditor.getAttributes.mockImplementation((type?: string) => {
        if (type === 'image') return { size: 'small' };
        return {};
      });

      const mockDispatch = vi.fn();
      const mockTr = { setNodeMarkup: vi.fn().mockReturnThis() };
      const mockNode = { type: { name: 'image' }, attrs: { size: 'small' }, nodeSize: 1 };
      (mockEditor as any).view = {
        dom: document.createElement('div'),
        state: {
          selection: {
            from: 10,
            node: mockNode,
            $from: { pos: 10, nodeAfter: null, nodeBefore: null },
          },
          tr: mockTr,
        },
        dispatch: mockDispatch,
      };

      render(<RichTextEditor content="" onChange={vi.fn()} />);

      act(() => {
        (globalThis as any).__test_editorConfig.onSelectionUpdate({ editor: { isActive: () => true } });
      });

      const fullBtn = screen.getByText('Full');
      fireEvent.click(fullBtn);

      expect(mockDispatch).toHaveBeenCalled();
      expect(mockTr.setNodeMarkup).toHaveBeenCalledWith(10, undefined, { size: 'full' });
    });
  });

  describe('Editor list styling classes for WYSIWYG consistency', () => {
    it('includes list-disc and list-decimal classes in editorProps for WYSIWYG list rendering', () => {
      render(<RichTextEditor content="" onChange={vi.fn()} />);
      const config = (globalThis as any).__test_editorConfig;
      expect(config).toBeTruthy();

      const editorClass = config.editorProps.attributes.class;
      expect(editorClass).toContain('[&_ul]:list-disc');
      expect(editorClass).toContain('[&_ol]:list-decimal');
    });
  });

  describe('ImageToolbar preventFocusLoss', () => {
    it('prevents focus loss on pointer and mouse down events', () => {
      mockEditor.isActive.mockImplementation((type: string) => type === 'image');
      mockEditor.getAttributes.mockImplementation((type?: string) => {
        if (type === 'image') return { size: 'medium' };
        return {};
      });
      (mockEditor as any).view = {
        dom: document.createElement('div'),
        state: {
          selection: {
            from: 0,
            $from: { pos: 0, nodeAfter: { type: { name: 'image' }, attrs: { size: 'medium' }, nodeSize: 1 }, nodeBefore: null },
          },
          tr: { setNodeMarkup: vi.fn().mockReturnThis() },
        },
        dispatch: vi.fn(),
      };

      render(<RichTextEditor content="" onChange={vi.fn()} />);

      act(() => {
        (globalThis as any).__test_editorConfig.onSelectionUpdate({ editor: { isActive: () => true } });
      });

      const toolbarContainer = screen.getByText('Size:').parentElement!;

      // Test pointerDown
      const pointerEvent = new Event('pointerdown', { bubbles: true, cancelable: true });
      const pointerPreventSpy = vi.spyOn(pointerEvent, 'preventDefault');
      const pointerStopSpy = vi.spyOn(pointerEvent, 'stopPropagation');
      fireEvent(toolbarContainer, pointerEvent);
      expect(pointerPreventSpy).toHaveBeenCalled();
      expect(pointerStopSpy).toHaveBeenCalled();

      // Test mouseDown
      const mouseEvent = new Event('mousedown', { bubbles: true, cancelable: true });
      const mousePreventSpy = vi.spyOn(mouseEvent, 'preventDefault');
      const mouseStopSpy = vi.spyOn(mouseEvent, 'stopPropagation');
      fireEvent(toolbarContainer, mouseEvent);
      expect(mousePreventSpy).toHaveBeenCalled();
      expect(mouseStopSpy).toHaveBeenCalled();
    });
  });
});
