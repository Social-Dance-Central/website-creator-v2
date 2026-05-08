import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockUpload = vi.fn().mockResolvedValue({ data: { path: 'u1/123.jpg' }, error: null });
const mockGetPublicUrl = vi.fn().mockReturnValue({ data: { publicUrl: 'https://cdn.test/image.jpg' } });
const mockGetUser = vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } } });

vi.mock('@/lib/supabase/externalClient', () => ({
  supabase: {
    auth: { getUser: (...args: any[]) => mockGetUser(...args) },
    storage: {
      from: vi.fn(() => ({
        upload: (...args: any[]) => mockUpload(...args),
        getPublicUrl: (...args: any[]) => mockGetPublicUrl(...args),
      })),
    },
  },
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/errorUtils', () => ({ getErrorMessage: vi.fn((e: any) => e?.message || 'Error') }));

import { ImageUpload } from '../ImageUpload';
import { toast } from 'sonner';

const defaultProps = {
  label: 'Cover Image',
  onChange: vi.fn(),
};

describe('ImageUpload', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
    mockUpload.mockResolvedValue({ data: { path: 'u1/123.jpg' }, error: null });
    mockGetPublicUrl.mockReturnValue({ data: { publicUrl: 'https://cdn.test/image.jpg' } });
  });

  it('renders label', () => {
    render(<ImageUpload {...defaultProps} />);
    expect(screen.getByText('Cover Image')).toBeInTheDocument();
  });

  it('shows image preview when value is provided', () => {
    render(<ImageUpload {...defaultProps} value="https://cdn.test/image.jpg" />);
    const img = screen.getByRole('img');
    expect(img).toBeInTheDocument();
    expect(img).toHaveAttribute('src', 'https://cdn.test/image.jpg');
  });

  it('shows "Default" badge when using defaultValue only', () => {
    render(<ImageUpload {...defaultProps} defaultValue="https://cdn.test/default.jpg" />);
    expect(screen.getByText('Default')).toBeInTheDocument();
  });

  it('shows remove button when custom value (not default)', () => {
    render(<ImageUpload {...defaultProps} value="https://cdn.test/custom.jpg" />);
    // Should have a remove button, not the Default badge
    expect(screen.queryByText('Default')).not.toBeInTheDocument();
    const removeButton = screen.getByRole('button', { hidden: false });
    expect(removeButton).toBeInTheDocument();
  });

  it('shows upload tabs when using default image', () => {
    render(<ImageUpload {...defaultProps} defaultValue="https://cdn.test/default.jpg" />);
    // When using default, tabs should still be visible to allow override
    expect(screen.getByText('Upload')).toBeInTheDocument();
    expect(screen.getByText('URL')).toBeInTheDocument();
  });

  it('hides tabs when custom value is set', () => {
    render(<ImageUpload {...defaultProps} value="https://cdn.test/custom.jpg" />);
    expect(screen.queryByText('Upload')).not.toBeInTheDocument();
    expect(screen.queryByText('URL')).not.toBeInTheDocument();
  });

  it('calls onChange with empty string when remove clicked', async () => {
    render(<ImageUpload {...defaultProps} value="https://cdn.test/custom.jpg" />);
    const removeButton = screen.getByRole('button');
    await userEvent.click(removeButton);
    expect(defaultProps.onChange).toHaveBeenCalledWith('');
  });

  it('shows helper text', () => {
    render(<ImageUpload {...defaultProps} helperText="Recommended: 1200x630px" />);
    expect(screen.getByText('Recommended: 1200x630px')).toBeInTheDocument();
  });

  it('rejects non-image files', async () => {
    render(<ImageUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeInTheDocument();

    const invalidFile = new File(['content'], 'script.js', { type: 'application/javascript' });
    fireEvent.change(fileInput, { target: { files: [invalidFile] } });

    expect(toast.error).toHaveBeenCalledWith(
      'Please upload a valid image file (JPEG, PNG, WebP, GIF, or HEIC)'
    );
    expect(defaultProps.onChange).not.toHaveBeenCalled();
  });

  it('rejects files over 5MB', async () => {
    render(<ImageUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const largeContent = new ArrayBuffer(6 * 1024 * 1024);
    const largeFile = new File([largeContent], 'big.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [largeFile] } });

    expect(toast.error).toHaveBeenCalledWith('Image size must be less than 5MB');
    expect(defaultProps.onChange).not.toHaveBeenCalled();
  });

  it('calls onChange with URL from URL input', async () => {
    const user = userEvent.setup();
    render(<ImageUpload {...defaultProps} />);

    await user.click(screen.getByRole('tab', { name: 'URL' }));

    const urlInput = screen.getByPlaceholderText('https://example.com/image.jpg');
    await user.type(urlInput, 'https://my-site.com/photo.jpg');

    const tabPanel = urlInput.closest('[role="tabpanel"]')!;
    const submitButton = tabPanel.querySelector('button')!;
    await user.click(submitButton);

    expect(defaultProps.onChange).toHaveBeenCalledWith('https://my-site.com/photo.jpg');
  });

  it('shows error for empty URL', async () => {
    const user = userEvent.setup();
    render(<ImageUpload {...defaultProps} />);

    await user.click(screen.getByRole('tab', { name: 'URL' }));

    const urlInput = screen.getByPlaceholderText('https://example.com/image.jpg');
    const tabPanel = urlInput.closest('[role="tabpanel"]')!;
    const submitButton = tabPanel.querySelector('button')!;
    await user.click(submitButton);

    expect(toast.error).toHaveBeenCalledWith('Please enter a valid URL');
  });

  // --- New tests for uncovered areas ---

  it('successfully uploads a valid image file and calls onChange with public URL', async () => {
    render(<ImageUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const validFile = new File(['image-content'], 'photo.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(mockUpload).toHaveBeenCalled();
    });

    await waitFor(() => {
      expect(defaultProps.onChange).toHaveBeenCalledWith('https://cdn.test/image.jpg');
    });

    expect(toast.success).toHaveBeenCalledWith('Image uploaded successfully!');
  });

  it('shows error toast when user is not logged in', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    render(<ImageUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const validFile = new File(['image-content'], 'photo.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('You must be logged in to upload images');
    });

    expect(defaultProps.onChange).not.toHaveBeenCalled();
  });

  it('shows error toast when supabase upload fails', async () => {
    mockUpload.mockResolvedValue({ data: null, error: { message: 'Upload failed' } });

    render(<ImageUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const validFile = new File(['image-content'], 'photo.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Upload failed');
    });

    expect(defaultProps.onChange).not.toHaveBeenCalled();
  });

  it('shows success toast when URL is submitted', async () => {
    const user = userEvent.setup();
    render(<ImageUpload {...defaultProps} />);

    await user.click(screen.getByRole('tab', { name: 'URL' }));

    const urlInput = screen.getByPlaceholderText('https://example.com/image.jpg');
    await user.type(urlInput, 'https://my-site.com/photo.jpg');

    const tabPanel = urlInput.closest('[role="tabpanel"]')!;
    const submitButton = tabPanel.querySelector('button')!;
    await user.click(submitButton);

    expect(toast.success).toHaveBeenCalledWith('Image URL added!');
  });

  it('shows success toast when image is removed', async () => {
    render(<ImageUpload {...defaultProps} value="https://cdn.test/custom.jpg" />);
    const removeButton = screen.getByRole('button');
    await userEvent.click(removeButton);

    expect(toast.success).toHaveBeenCalledWith('Image removed');
  });

  it('does not show remove button when using default image', () => {
    render(<ImageUpload {...defaultProps} defaultValue="https://cdn.test/default.jpg" />);
    // The Default badge is shown instead of a remove button
    expect(screen.getByText('Default')).toBeInTheDocument();
    // No destructive button should exist
    const buttons = screen.queryAllByRole('button');
    // Any buttons present should be upload-related tabs, not a remove button
    buttons.forEach(button => {
      expect(button.className).not.toContain('destructive');
    });
  });

  it('shows image preview with defaultValue when no custom value is set', () => {
    render(<ImageUpload {...defaultProps} defaultValue="https://cdn.test/default.jpg" />);
    const img = screen.getByRole('img');
    expect(img).toHaveAttribute('src', 'https://cdn.test/default.jpg');
  });

  it('file input has correct accept attribute for image types', () => {
    render(<ImageUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]');
    expect(fileInput).toBeInTheDocument();
    expect(fileInput).toHaveAttribute('accept', 'image/jpeg,image/jpg,image/png,image/webp,image/gif,image/heic,image/heif,.heic,.heif');
  });

  it('uses pageId in the storage path when provided', async () => {
    render(<ImageUpload {...defaultProps} pageId="page-789" />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const validFile = new File(['image-content'], 'photo.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(mockUpload).toHaveBeenCalled();
    });

    const uploadedFileName = mockUpload.mock.calls[0][0];
    expect(uploadedFileName).toMatch(/^page-789\//);
  });

  it('clears URL input after successful URL submission', async () => {
    const user = userEvent.setup();
    render(<ImageUpload {...defaultProps} />);

    await user.click(screen.getByRole('tab', { name: 'URL' }));

    const urlInput = screen.getByPlaceholderText('https://example.com/image.jpg') as HTMLInputElement;
    await user.type(urlInput, 'https://my-site.com/photo.jpg');

    const tabPanel = urlInput.closest('[role="tabpanel"]')!;
    const submitButton = tabPanel.querySelector('button')!;
    await user.click(submitButton);

    expect(urlInput.value).toBe('');
  });

  it('does not render helper text when not provided', () => {
    render(<ImageUpload {...defaultProps} />);
    // Only the format hint should be present, not custom helper text
    const helperTexts = screen.queryAllByText(/Recommended/);
    expect(helperTexts).toHaveLength(0);
  });

  it('does nothing when file input change fires with no files (line 38 guard)', () => {
    render(<ImageUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    // Fire change event with no files (simulates user cancelling file picker)
    fireEvent.change(fileInput, { target: { files: [] } });

    // Nothing should happen: no upload, no onChange, no toast
    expect(mockUpload).not.toHaveBeenCalled();
    expect(defaultProps.onChange).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });
});
