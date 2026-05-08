import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockUpload = vi.fn().mockResolvedValue({ data: { path: 'u1/123.mp4' }, error: null });
const mockGetPublicUrl = vi.fn().mockReturnValue({ data: { publicUrl: 'https://cdn.test/video.mp4' } });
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

import { VideoUpload } from '../VideoUpload';
import { toast } from 'sonner';

const defaultProps = {
  label: 'Background Video',
  value: '',
  onChange: vi.fn(),
};

describe('VideoUpload', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
    mockUpload.mockResolvedValue({ data: { path: 'u1/123.mp4' }, error: null });
    mockGetPublicUrl.mockReturnValue({ data: { publicUrl: 'https://cdn.test/video.mp4' } });
  });

  it('renders label', () => {
    render(<VideoUpload {...defaultProps} />);
    expect(screen.getByText('Background Video')).toBeInTheDocument();
  });

  it('shows video preview when value is provided', () => {
    render(<VideoUpload {...defaultProps} value="https://cdn.test/video.mp4" />);
    const video = document.querySelector('video');
    expect(video).toBeInTheDocument();
    expect(video).toHaveAttribute('src', 'https://cdn.test/video.mp4');
  });

  it('shows remove button when value is provided', () => {
    render(<VideoUpload {...defaultProps} value="https://cdn.test/video.mp4" />);
    const removeButton = screen.getByRole('button');
    expect(removeButton).toBeInTheDocument();
  });

  it('hides upload tabs when value is provided', () => {
    render(<VideoUpload {...defaultProps} value="https://cdn.test/video.mp4" />);
    expect(screen.queryByText('Upload')).not.toBeInTheDocument();
    expect(screen.queryByText('URL')).not.toBeInTheDocument();
  });

  it('shows Upload and URL tabs when no value', () => {
    render(<VideoUpload {...defaultProps} />);
    expect(screen.getByText('Upload')).toBeInTheDocument();
    expect(screen.getByText('URL')).toBeInTheDocument();
  });

  it('calls onChange with empty string when remove button clicked', async () => {
    render(<VideoUpload {...defaultProps} value="https://cdn.test/video.mp4" />);
    const removeButton = screen.getByRole('button');
    await userEvent.click(removeButton);
    expect(defaultProps.onChange).toHaveBeenCalledWith('');
  });

  it('shows helper text when provided', () => {
    render(<VideoUpload {...defaultProps} helperText="Upload a short video clip" />);
    expect(screen.getByText('Upload a short video clip')).toBeInTheDocument();
  });

  it('rejects non-video files', async () => {
    render(<VideoUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeInTheDocument();

    const invalidFile = new File(['content'], 'test.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [invalidFile] } });

    expect(toast.error).toHaveBeenCalledWith(
      'Please upload a valid video file (MP4, WebM, or MOV)'
    );
    expect(defaultProps.onChange).not.toHaveBeenCalled();
  });

  it('rejects files over 8MB', async () => {
    render(<VideoUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const largeContent = new ArrayBuffer(9 * 1024 * 1024);
    const largeFile = new File([largeContent], 'big.mp4', { type: 'video/mp4' });
    fireEvent.change(fileInput, { target: { files: [largeFile] } });

    expect(toast.error).toHaveBeenCalledWith('Video size must be less than 8MB');
    expect(defaultProps.onChange).not.toHaveBeenCalled();
  });

  it('calls onChange with URL from URL input', async () => {
    const user = userEvent.setup();
    render(<VideoUpload {...defaultProps} />);

    // Click the URL tab
    await user.click(screen.getByRole('tab', { name: 'URL' }));

    const urlInput = screen.getByPlaceholderText('https://example.com/video.mp4');
    await user.type(urlInput, 'https://my-site.com/clip.mp4');

    // Find the submit button within the URL tab panel
    const tabPanel = urlInput.closest('[role="tabpanel"]')!;
    const submitButton = tabPanel.querySelector('button')!;
    await user.click(submitButton);

    expect(defaultProps.onChange).toHaveBeenCalledWith('https://my-site.com/clip.mp4');
  });

  it('shows error toast for empty URL', async () => {
    const user = userEvent.setup();
    render(<VideoUpload {...defaultProps} />);

    await user.click(screen.getByRole('tab', { name: 'URL' }));

    const urlInput = screen.getByPlaceholderText('https://example.com/video.mp4');
    const tabPanel = urlInput.closest('[role="tabpanel"]')!;
    const submitButton = tabPanel.querySelector('button')!;
    await user.click(submitButton);

    expect(toast.error).toHaveBeenCalledWith('Please enter a valid URL');
  });

  it('shows file input for upload tab', () => {
    render(<VideoUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]');
    expect(fileInput).toBeInTheDocument();
    expect(fileInput).toHaveAttribute('accept', 'video/mp4,video/webm,video/quicktime');
  });

  // --- New tests for uncovered areas ---

  it('successfully uploads a valid video file and calls onChange with public URL', async () => {
    render(<VideoUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const validFile = new File(['video-content'], 'clip.mp4', { type: 'video/mp4' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(mockUpload).toHaveBeenCalled();
    });

    await waitFor(() => {
      expect(defaultProps.onChange).toHaveBeenCalledWith('https://cdn.test/video.mp4');
    });

    expect(toast.success).toHaveBeenCalledWith('Video uploaded successfully!');
  });

  it('shows error toast when user is not logged in', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    render(<VideoUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const validFile = new File(['video-content'], 'clip.mp4', { type: 'video/mp4' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('You must be logged in to upload videos');
    });

    expect(defaultProps.onChange).not.toHaveBeenCalled();
  });

  it('shows error toast when supabase upload fails', async () => {
    mockUpload.mockResolvedValue({ data: null, error: { message: 'Storage quota exceeded' } });

    render(<VideoUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const validFile = new File(['video-content'], 'clip.mp4', { type: 'video/mp4' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Storage quota exceeded');
    });

    expect(defaultProps.onChange).not.toHaveBeenCalled();
  });

  it('video preview renders with controls, muted and playsInline attributes', () => {
    render(<VideoUpload {...defaultProps} value="https://cdn.test/video.mp4" />);
    const video = document.querySelector('video') as HTMLVideoElement;
    expect(video).toBeInTheDocument();
    expect(video).toHaveAttribute('controls');
    expect(video.muted).toBe(true);
    expect(video).toHaveAttribute('playsinline');
  });

  it('shows success toast when URL is submitted', async () => {
    const user = userEvent.setup();
    render(<VideoUpload {...defaultProps} />);

    await user.click(screen.getByRole('tab', { name: 'URL' }));

    const urlInput = screen.getByPlaceholderText('https://example.com/video.mp4');
    await user.type(urlInput, 'https://my-site.com/clip.mp4');

    const tabPanel = urlInput.closest('[role="tabpanel"]')!;
    const submitButton = tabPanel.querySelector('button')!;
    await user.click(submitButton);

    expect(toast.success).toHaveBeenCalledWith('Video URL added!');
  });

  it('shows success toast when video is removed', async () => {
    render(<VideoUpload {...defaultProps} value="https://cdn.test/video.mp4" />);
    const removeButton = screen.getByRole('button');
    await userEvent.click(removeButton);

    expect(toast.success).toHaveBeenCalledWith('Video removed');
  });

  it('accepts WebM video files', async () => {
    render(<VideoUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const webmFile = new File(['video-content'], 'clip.webm', { type: 'video/webm' });
    fireEvent.change(fileInput, { target: { files: [webmFile] } });

    // Should NOT show an error for valid video type
    expect(toast.error).not.toHaveBeenCalledWith(
      'Please upload a valid video file (MP4, WebM, or MOV)'
    );
  });

  it('accepts QuickTime (MOV) video files', async () => {
    render(<VideoUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const movFile = new File(['video-content'], 'clip.mov', { type: 'video/quicktime' });
    fireEvent.change(fileInput, { target: { files: [movFile] } });

    // Should NOT show an error for valid video type
    expect(toast.error).not.toHaveBeenCalledWith(
      'Please upload a valid video file (MP4, WebM, or MOV)'
    );
  });

  it('uses pageId in the storage path when provided', async () => {
    render(<VideoUpload {...defaultProps} pageId="page-123" />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const validFile = new File(['video-content'], 'clip.mp4', { type: 'video/mp4' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(mockUpload).toHaveBeenCalled();
    });

    // The first argument to upload should contain the pageId
    const uploadedFileName = mockUpload.mock.calls[0][0];
    expect(uploadedFileName).toMatch(/^page-123\//);
  });

  it('does not render helper text when not provided', () => {
    render(<VideoUpload {...defaultProps} />);
    // The static format hint is always shown, but custom helper text should not be
    const helperTexts = screen.queryAllByText(/Upload a short/);
    expect(helperTexts).toHaveLength(0);
  });

  it('clears URL input after successful URL submission', async () => {
    const user = userEvent.setup();
    render(<VideoUpload {...defaultProps} />);

    await user.click(screen.getByRole('tab', { name: 'URL' }));

    const urlInput = screen.getByPlaceholderText('https://example.com/video.mp4') as HTMLInputElement;
    await user.type(urlInput, 'https://my-site.com/clip.mp4');

    const tabPanel = urlInput.closest('[role="tabpanel"]')!;
    const submitButton = tabPanel.querySelector('button')!;
    await user.click(submitButton);

    expect(urlInput.value).toBe('');
  });

  it('does nothing when no file is selected (empty files list)', () => {
    render(<VideoUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(fileInput, { target: { files: [] } });

    expect(mockUpload).not.toHaveBeenCalled();
    expect(defaultProps.onChange).not.toHaveBeenCalled();
  });

  it('uses user.id as folder when pageId is not provided', async () => {
    render(<VideoUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const validFile = new File(['video-content'], 'clip.mp4', { type: 'video/mp4' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(mockUpload).toHaveBeenCalled();
    });

    // The first argument to upload should contain the user id (u1)
    const uploadedFileName = mockUpload.mock.calls[0][0];
    expect(uploadedFileName).toMatch(/^u1\//);
  });

  it('handles URL input onChange', async () => {
    const user = userEvent.setup();
    render(<VideoUpload {...defaultProps} />);

    await user.click(screen.getByRole('tab', { name: 'URL' }));

    const urlInput = screen.getByPlaceholderText('https://example.com/video.mp4') as HTMLInputElement;
    await user.type(urlInput, 'abc');
    expect(urlInput.value).toBe('abc');
  });

  it('simulates upload progress via interval (line 66)', async () => {
    vi.useFakeTimers();

    // Make upload take a while by using a deferred promise
    let resolveUpload!: (value: any) => void;
    const uploadPromise = new Promise((resolve) => { resolveUpload = resolve; });
    mockUpload.mockReturnValue(uploadPromise);

    render(<VideoUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const validFile = new File(['video-content'], 'clip.mp4', { type: 'video/mp4' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    // Wait for the auth check to resolve
    await vi.advanceTimersByTimeAsync(0);

    // Now the interval is running (200ms intervals, incrementing progress by 10, capped at 90)
    // Advance 5 intervals (1000ms) => progress should be 50
    await vi.advanceTimersByTimeAsync(1000);

    // The Progress component should be rendered with a value
    const progressBar = document.querySelector('[role="progressbar"]');
    expect(progressBar).toBeInTheDocument();

    // Resolve the upload to complete
    resolveUpload({ data: { path: 'u1/123.mp4' }, error: null });
    await vi.advanceTimersByTimeAsync(0);

    vi.useRealTimers();
  });
});
