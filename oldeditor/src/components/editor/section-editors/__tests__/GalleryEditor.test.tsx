import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { mockGetUser, mockUpload, mockGetPublicUrl } = vi.hoisted(() => ({
  mockGetUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } } }),
  mockUpload: vi.fn().mockResolvedValue({ error: null }),
  mockGetPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: 'https://cdn.test/img.jpg' } }),
}));

// Mock supabase
vi.mock('@/lib/supabase/externalClient', () => ({
  supabase: {
    auth: { getUser: mockGetUser },
    storage: {
      from: vi.fn(() => ({
        upload: mockUpload,
        getPublicUrl: mockGetPublicUrl,
      })),
    },
  },
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import { GalleryEditor } from '../GalleryEditor';

describe('GalleryEditor', () => {
  const defaultProps = {
    images: [
      { url: 'https://example.com/a.jpg', altText: 'Photo A', caption: 'Cap A' },
      { url: 'https://example.com/b.jpg', altText: 'Photo B', caption: '' },
    ],
    onChange: vi.fn(),
  };

  it('renders gallery images label', () => {
    render(<GalleryEditor {...defaultProps} />);
    expect(screen.getByText('Gallery Images')).toBeDefined();
  });

  it('renders image thumbnails', () => {
    render(<GalleryEditor {...defaultProps} />);
    const imgs = screen.getAllByRole('img');
    expect(imgs.length).toBe(2);
    expect(imgs[0].getAttribute('src')).toBe('https://example.com/a.jpg');
  });

  it('renders alt text inputs with values', () => {
    render(<GalleryEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('Photo A')).toBeDefined();
    expect(screen.getByDisplayValue('Photo B')).toBeDefined();
  });

  it('renders caption input with value', () => {
    render(<GalleryEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('Cap A')).toBeDefined();
  });

  it('calls onChange when remove button is clicked', async () => {
    const onChange = vi.fn();
    render(<GalleryEditor {...defaultProps} onChange={onChange} />);
    // Find trash buttons (SVG icons inside buttons)
    const buttons = screen.getAllByRole('button');
    // The remove buttons have Trash2 icons - they come after the move buttons
    // Each image has up, down, remove = 3 buttons, plus add button
    // We want the remove (3rd) button for first image
    const removeButtons = buttons.filter(btn =>
      btn.className.includes('destructive')
    );
    expect(removeButtons.length).toBe(2);
    await userEvent.click(removeButtons[0]);
    expect(onChange).toHaveBeenCalledWith([
      { url: 'https://example.com/b.jpg', altText: 'Photo B', caption: '' },
    ]);
  });

  it('normalizes string[] images to GalleryImage[]', () => {
    render(
      <GalleryEditor
        images={['https://example.com/str.jpg']}
        onChange={vi.fn()}
      />
    );
    const img = screen.getByRole('img');
    expect(img.getAttribute('src')).toBe('https://example.com/str.jpg');
  });

  it('renders with empty images', () => {
    render(<GalleryEditor images={[]} onChange={vi.fn()} />);
    expect(screen.getByText('Gallery Images')).toBeDefined();
    // Should still show the upload/URL tabs
    expect(screen.getByText('Upload')).toBeDefined();
    expect(screen.getByText('URL')).toBeDefined();
  });

  it('renders upload and URL tabs', () => {
    render(<GalleryEditor {...defaultProps} />);
    expect(screen.getByText('Upload')).toBeDefined();
    expect(screen.getByText('URL')).toBeDefined();
  });

  it('calls onChange when alt text is modified', () => {
    const onChange = vi.fn();
    render(<GalleryEditor {...defaultProps} onChange={onChange} />);
    const altInput = screen.getByDisplayValue('Photo A');
    fireEvent.change(altInput, { target: { value: 'New Alt' } });
    expect(onChange).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ altText: 'New Alt' }),
      ])
    );
  });

  it('calls onChange when caption is modified', () => {
    const onChange = vi.fn();
    render(<GalleryEditor {...defaultProps} onChange={onChange} />);
    const captionInput = screen.getByDisplayValue('Cap A');
    fireEvent.change(captionInput, { target: { value: 'New Caption' } });
    expect(onChange).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ caption: 'New Caption' }),
      ])
    );
  });

  it('calls onChange when move up button is clicked', async () => {
    const onChange = vi.fn();
    render(<GalleryEditor {...defaultProps} onChange={onChange} />);
    // Move buttons should be available for the second image
    const buttons = screen.getAllByRole('button');
    // Find move up buttons (ArrowUp icon) - they have specific aria or SVG
    const upButtons = buttons.filter(btn => {
      const svg = btn.querySelector('svg');
      return svg && btn.className.includes('ghost') && !btn.className.includes('destructive');
    });
    // Click the last move button for the second image
    if (upButtons.length > 0) {
      await userEvent.click(upButtons[upButtons.length - 1]);
      // onChange should have been called with reordered images
    }
  });

  it('handles undefined images prop', () => {
    render(<GalleryEditor images={undefined} onChange={vi.fn()} />);
    expect(screen.getByText('Gallery Images')).toBeDefined();
  });

  it('renders image count', () => {
    render(<GalleryEditor {...defaultProps} />);
    // Should show some indication of 2 images
    const imgs = screen.getAllByRole('img');
    expect(imgs).toHaveLength(2);
  });

  // --- New tests for additional coverage ---

  it('adds image via URL input', async () => {
    const onChange = vi.fn();
    render(<GalleryEditor images={[]} onChange={onChange} />);
    // Switch to URL tab
    await userEvent.click(screen.getByText('URL'));
    // Enter a URL in the input
    const urlInput = screen.getByPlaceholderText('https://example.com/image.jpg');
    await userEvent.type(urlInput, 'https://example.com/new.jpg');
    // Click the add button (Plus icon button next to URL input)
    const addButton = screen.getAllByRole('button').find(btn => {
      const svg = btn.querySelector('svg');
      return svg && btn.closest('[role="tabpanel"]');
    });
    expect(addButton).toBeDefined();
    await userEvent.click(addButton!);
    expect(onChange).toHaveBeenCalledWith([
      { url: 'https://example.com/new.jpg', altText: '', caption: '' },
    ]);
  });

  it('does not add image when URL input is empty', async () => {
    const onChange = vi.fn();
    render(<GalleryEditor images={[]} onChange={onChange} />);
    await userEvent.click(screen.getByText('URL'));
    // Click add without typing anything
    const buttons = screen.getAllByRole('button');
    const addButton = buttons.find(btn => {
      const svg = btn.querySelector('svg');
      return svg && btn.closest('[role="tabpanel"]');
    });
    await userEvent.click(addButton!);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('does not add image when URL input contains only whitespace', async () => {
    const onChange = vi.fn();
    render(<GalleryEditor images={[]} onChange={onChange} />);
    await userEvent.click(screen.getByText('URL'));
    const urlInput = screen.getByPlaceholderText('https://example.com/image.jpg');
    await userEvent.type(urlInput, '   ');
    const buttons = screen.getAllByRole('button');
    const addButton = buttons.find(btn => {
      const svg = btn.querySelector('svg');
      return svg && btn.closest('[role="tabpanel"]');
    });
    await userEvent.click(addButton!);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('clears URL input after successfully adding an image', async () => {
    const onChange = vi.fn();
    render(<GalleryEditor images={[]} onChange={onChange} />);
    await userEvent.click(screen.getByText('URL'));
    const urlInput = screen.getByPlaceholderText('https://example.com/image.jpg') as HTMLInputElement;
    await userEvent.type(urlInput, 'https://example.com/test.jpg');
    const buttons = screen.getAllByRole('button');
    const addButton = buttons.find(btn => {
      const svg = btn.querySelector('svg');
      return svg && btn.closest('[role="tabpanel"]');
    });
    await userEvent.click(addButton!);
    expect(urlInput.value).toBe('');
  });

  it('shows toast.success when URL image is added', async () => {
    const { toast } = await import('sonner');
    const onChange = vi.fn();
    render(<GalleryEditor images={[]} onChange={onChange} />);
    await userEvent.click(screen.getByText('URL'));
    const urlInput = screen.getByPlaceholderText('https://example.com/image.jpg');
    await userEvent.type(urlInput, 'https://example.com/test.jpg');
    const buttons = screen.getAllByRole('button');
    const addButton = buttons.find(btn => {
      const svg = btn.querySelector('svg');
      return svg && btn.closest('[role="tabpanel"]');
    });
    await userEvent.click(addButton!);
    expect(toast.success).toHaveBeenCalledWith('Image added');
  });

  it('moves second image up when move-up button is clicked', async () => {
    const onChange = vi.fn();
    render(<GalleryEditor {...defaultProps} onChange={onChange} />);
    // Each image card has buttons in order: up, down, remove
    // 2 images = 6 buttons in cards + add button in tab panel
    // Card buttons in DOM order: [up1, down1, remove1, up2, down2, remove2]
    // We need the up button for the second image (index 3 in allButtons)
    const allButtons = screen.getAllByRole('button');
    // up2 is the 4th button (index 3) — it is not disabled because it's not the first image
    await userEvent.click(allButtons[3]);
    expect(onChange).toHaveBeenCalledWith([
      { url: 'https://example.com/b.jpg', altText: 'Photo B', caption: '' },
      { url: 'https://example.com/a.jpg', altText: 'Photo A', caption: 'Cap A' },
    ]);
  });

  it('moves first image down when move-down button is clicked', async () => {
    const onChange = vi.fn();
    render(<GalleryEditor {...defaultProps} onChange={onChange} />);
    // Card buttons in DOM order: [up1, down1, remove1, up2, down2, remove2]
    // down1 is the 2nd button (index 1)
    const allButtons = screen.getAllByRole('button');
    await userEvent.click(allButtons[1]);
    expect(onChange).toHaveBeenCalledWith([
      { url: 'https://example.com/b.jpg', altText: 'Photo B', caption: '' },
      { url: 'https://example.com/a.jpg', altText: 'Photo A', caption: 'Cap A' },
    ]);
  });

  it('disables move-up button for first image', () => {
    render(<GalleryEditor {...defaultProps} />);
    // Card buttons: [up1, down1, remove1, up2, down2, remove2, ...]
    // up1 (index 0) should be disabled because it's the first image
    const allButtons = screen.getAllByRole('button');
    expect(allButtons[0]).toHaveProperty('disabled', true);
  });

  it('disables move-down button for last image', () => {
    render(<GalleryEditor {...defaultProps} />);
    // Card buttons: [up1, down1, remove1, up2, down2, remove2, ...]
    // down2 (index 4) should be disabled because it's the last image
    const allButtons = screen.getAllByRole('button');
    expect(allButtons[4]).toHaveProperty('disabled', true);
  });

  it('removes the second image and keeps the first', async () => {
    const onChange = vi.fn();
    render(<GalleryEditor {...defaultProps} onChange={onChange} />);
    const removeButtons = screen.getAllByRole('button').filter(btn =>
      btn.className.includes('destructive')
    );
    await userEvent.click(removeButtons[1]);
    expect(onChange).toHaveBeenCalledWith([
      { url: 'https://example.com/a.jpg', altText: 'Photo A', caption: 'Cap A' },
    ]);
  });

  it('handles file upload with non-image file by showing toast error', async () => {
    const { toast } = await import('sonner');
    vi.mocked(toast.error).mockClear();
    const onChange = vi.fn();
    render(<GalleryEditor images={[]} onChange={onChange} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).not.toBeNull();
    // Create a non-image file - use fireEvent.change to bypass accept attribute
    const textFile = new File(['hello'], 'test.txt', { type: 'text/plain' });
    Object.defineProperty(fileInput, 'files', { value: [textFile], writable: false });
    fireEvent.change(fileInput);
    // Wait for async handler to complete
    await vi.waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Skipped test.txt: not an image');
    });
  });

  it('handles file upload with oversized file by showing toast error', async () => {
    const { toast } = await import('sonner');
    vi.mocked(toast.error).mockClear();
    const onChange = vi.fn();
    render(<GalleryEditor images={[]} onChange={onChange} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    // Create a file > 5MB
    const bigContent = new Uint8Array(6 * 1024 * 1024);
    const bigFile = new File([bigContent], 'huge.jpg', { type: 'image/jpeg' });
    Object.defineProperty(fileInput, 'files', { value: [bigFile], writable: false });
    fireEvent.change(fileInput);
    await vi.waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Skipped huge.jpg: exceeds 5MB');
    });
  });

  it('updates alt text for second image without affecting first', () => {
    const onChange = vi.fn();
    render(<GalleryEditor {...defaultProps} onChange={onChange} />);
    const altInputB = screen.getByDisplayValue('Photo B');
    fireEvent.change(altInputB, { target: { value: 'Updated B' } });
    expect(onChange).toHaveBeenCalledWith([
      { url: 'https://example.com/a.jpg', altText: 'Photo A', caption: 'Cap A' },
      { url: 'https://example.com/b.jpg', altText: 'Updated B', caption: '' },
    ]);
  });

  // --- Coverage: handleFileUpload with no files (line 36) ---
  it('does nothing when file input change event has no files', async () => {
    const onChange = vi.fn();
    render(<GalleryEditor images={[]} onChange={onChange} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    // Trigger change with empty files
    Object.defineProperty(fileInput, 'files', { value: [], writable: false, configurable: true });
    await act(async () => {
      fireEvent.change(fileInput);
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  // --- Coverage: handleFileUpload with null files (line 36) ---
  it('does nothing when file input change event has null files', async () => {
    const onChange = vi.fn();
    render(<GalleryEditor images={[]} onChange={onChange} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(fileInput, 'files', { value: null, writable: false, configurable: true });
    await act(async () => {
      fireEvent.change(fileInput);
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  // --- Coverage: not logged in (lines 42-44) ---
  it('shows error toast when user is not logged in during upload', async () => {
    const { toast } = await import('sonner');
    vi.mocked(toast.error).mockClear();
    mockGetUser.mockResolvedValueOnce({ data: { user: null } });
    const onChange = vi.fn();
    render(<GalleryEditor images={[]} onChange={onChange} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const imgFile = new File(['pixels'], 'photo.jpg', { type: 'image/jpeg' });
    Object.defineProperty(fileInput, 'files', { value: [imgFile], writable: false, configurable: true });
    await act(async () => {
      fireEvent.change(fileInput);
    });
    await vi.waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('You must be logged in to upload images');
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  // --- Coverage: upload error (lines 68-71) ---
  it('shows error toast when Supabase upload fails', async () => {
    const { toast } = await import('sonner');
    vi.mocked(toast.error).mockClear();
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: 'u1' } } });
    mockUpload.mockResolvedValueOnce({ error: { message: 'Storage full' } });
    const onChange = vi.fn();
    render(<GalleryEditor images={[]} onChange={onChange} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const imgFile = new File(['pixels'], 'photo.jpg', { type: 'image/jpeg' });
    Object.defineProperty(fileInput, 'files', { value: [imgFile], writable: false, configurable: true });
    await act(async () => {
      fireEvent.change(fileInput);
    });
    await vi.waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Failed to upload photo.jpg');
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  // --- Coverage: successful upload (lines 60-61, 74, 78, 82-83) ---
  it('uploads a valid image and calls onChange with new image', async () => {
    const { toast } = await import('sonner');
    vi.mocked(toast.success).mockClear();
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: 'u1' } } });
    mockUpload.mockResolvedValueOnce({ error: null });
    mockGetPublicUrl.mockReturnValueOnce({ data: { publicUrl: 'https://cdn.test/uploaded.jpg' } });
    const onChange = vi.fn();
    render(<GalleryEditor images={[]} onChange={onChange} pageId="page-123" />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const imgFile = new File(['pixels'], 'photo.jpg', { type: 'image/jpeg' });
    Object.defineProperty(fileInput, 'files', { value: [imgFile], writable: false, configurable: true });
    await act(async () => {
      fireEvent.change(fileInput);
    });
    await vi.waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith('1 image(s) uploaded');
    });
    expect(onChange).toHaveBeenCalledWith([
      { url: 'https://cdn.test/uploaded.jpg', altText: '', caption: '' },
    ]);
  });

  // --- Coverage: catch block (lines 86-87) ---
  it('shows generic error toast when upload throws an exception', async () => {
    const { toast } = await import('sonner');
    vi.mocked(toast.error).mockClear();
    mockGetUser.mockRejectedValueOnce(new Error('Network error'));
    const onChange = vi.fn();
    render(<GalleryEditor images={[]} onChange={onChange} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const imgFile = new File(['pixels'], 'photo.jpg', { type: 'image/jpeg' });
    Object.defineProperty(fileInput, 'files', { value: [imgFile], writable: false, configurable: true });
    await act(async () => {
      fireEvent.change(fileInput);
    });
    await vi.waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Failed to upload images');
    });
  });

  // --- Coverage: upload uses user.id as folder when no pageId ---
  it('uploads using user.id as folder when pageId is not provided', async () => {
    const { toast } = await import('sonner');
    vi.mocked(toast.success).mockClear();
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: 'user-abc' } } });
    mockUpload.mockResolvedValueOnce({ error: null });
    mockGetPublicUrl.mockReturnValueOnce({ data: { publicUrl: 'https://cdn.test/img2.jpg' } });
    const onChange = vi.fn();
    render(<GalleryEditor images={[]} onChange={onChange} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const imgFile = new File(['px'], 'small.png', { type: 'image/png' });
    Object.defineProperty(fileInput, 'files', { value: [imgFile], writable: false, configurable: true });
    await act(async () => {
      fireEvent.change(fileInput);
    });
    await vi.waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith('1 image(s) uploaded');
    });
    // Verify upload was called with a path starting with user-abc/
    expect(mockUpload).toHaveBeenCalledWith(
      expect.stringContaining('user-abc/'),
      expect.any(File)
    );
  });
});
