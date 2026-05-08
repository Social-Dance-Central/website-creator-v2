import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockToast = vi.fn();
vi.mock('@/hooks/public/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}));

const mockUpload = vi.fn().mockResolvedValue({ error: null });
const mockGetPublicUrl = vi.fn().mockReturnValue({ data: { publicUrl: 'https://cdn.test/doc.pdf' } });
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

import { FileUpload, getFileIcon, formatFileSize } from '../FileUpload';
import { FileText, FileArchive, FileSpreadsheet, File as FileIcon } from 'lucide-react';

const defaultProps = {
  onUpload: vi.fn(),
};

describe('FileUpload', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
    mockUpload.mockResolvedValue({ error: null });
    mockGetPublicUrl.mockReturnValue({ data: { publicUrl: 'https://cdn.test/doc.pdf' } });
  });

  it('renders "Upload File" label', () => {
    render(<FileUpload {...defaultProps} />);
    expect(screen.getByText('Upload File')).toBeInTheDocument();
  });

  it('renders URL button', () => {
    render(<FileUpload {...defaultProps} />);
    expect(screen.getByText('URL')).toBeInTheDocument();
  });

  it('calls onUpload with correct data when URL submitted', async () => {
    const user = userEvent.setup();
    render(<FileUpload {...defaultProps} />);

    // Click URL button to show URL input
    await user.click(screen.getByText('URL'));

    const urlInput = screen.getByPlaceholderText('Enter file URL...');
    await user.type(urlInput, 'https://example.com/document.pdf');

    await user.click(screen.getByText('Add'));

    expect(defaultProps.onUpload).toHaveBeenCalledWith({
      url: 'https://example.com/document.pdf',
      name: 'document',
      fileName: 'document.pdf',
      fileSize: 0,
      fileType: 'application/octet-stream',
    });
  });

  it('rejects invalid file types', async () => {
    render(<FileUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const invalidFile = new File(['content'], 'script.js', { type: 'application/javascript' });
    fireEvent.change(fileInput, { target: { files: [invalidFile] } });

    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Invalid file type',
        variant: 'destructive',
      })
    );
    expect(defaultProps.onUpload).not.toHaveBeenCalled();
  });

  it('rejects files over 6MB', async () => {
    render(<FileUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const largeContent = new ArrayBuffer(7 * 1024 * 1024);
    const largeFile = new File([largeContent], 'large.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [largeFile] } });

    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'File too large',
        variant: 'destructive',
      })
    );
    expect(defaultProps.onUpload).not.toHaveBeenCalled();
  });

  it('shows URL input when URL button clicked', async () => {
    const user = userEvent.setup();
    render(<FileUpload {...defaultProps} />);

    expect(screen.queryByPlaceholderText('Enter file URL...')).not.toBeInTheDocument();

    await user.click(screen.getByText('URL'));

    expect(screen.getByPlaceholderText('Enter file URL...')).toBeInTheDocument();
  });

  it('hides URL input when close button clicked', async () => {
    const user = userEvent.setup();
    render(<FileUpload {...defaultProps} />);

    // Open URL input
    await user.click(screen.getByText('URL'));
    expect(screen.getByPlaceholderText('Enter file URL...')).toBeInTheDocument();

    // The close button is the ghost button with the X icon - it's the last button in the URL input row
    const urlRow = screen.getByPlaceholderText('Enter file URL...').closest('.flex')!;
    const buttons = urlRow.querySelectorAll('button');
    const closeButton = buttons[buttons.length - 1]; // last button is the X/close
    await user.click(closeButton);

    expect(screen.queryByPlaceholderText('Enter file URL...')).not.toBeInTheDocument();
  });

  it('renders supported file types help text', () => {
    render(<FileUpload {...defaultProps} />);
    expect(
      screen.getByText('Supported: PDF, ZIP, DOC, XLS, PPT, TXT, CSV (max 6MB)')
    ).toBeInTheDocument();
  });

  it('getFileIcon returns FileText for pdf type', () => {
    expect(getFileIcon('application/pdf')).toBe(FileText);
  });

  it('getFileIcon returns FileArchive for zip type', () => {
    expect(getFileIcon('application/zip')).toBe(FileArchive);
  });

  it('formatFileSize formats bytes correctly', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(500)).toBe('500 B');
    expect(formatFileSize(1500)).toBe('1.5 KB');
    expect(formatFileSize(2000000)).toBe('1.9 MB');
  });

  it('getFileIcon returns File for unknown type', () => {
    expect(getFileIcon('application/octet-stream')).toBe(FileIcon);
  });

  // --- New tests for uncovered areas ---

  it('successfully uploads a valid file and calls onUpload with file data', async () => {
    render(<FileUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const validFile = new File(['pdf-content'], 'report.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(mockUpload).toHaveBeenCalled();
    });

    await waitFor(() => {
      expect(defaultProps.onUpload).toHaveBeenCalledWith({
        url: 'https://cdn.test/doc.pdf',
        name: 'report',
        fileName: 'report.pdf',
        fileSize: validFile.size,
        fileType: 'application/pdf',
      });
    });

    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'File uploaded',
      })
    );
  });

  it('shows authentication error when user is not logged in', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    render(<FileUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const validFile = new File(['pdf-content'], 'report.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Authentication required',
          variant: 'destructive',
        })
      );
    });

    expect(defaultProps.onUpload).not.toHaveBeenCalled();
  });

  it('shows upload failed error when supabase upload fails', async () => {
    mockUpload.mockResolvedValue({ error: { message: 'Bucket not found' } });

    render(<FileUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const validFile = new File(['pdf-content'], 'report.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Upload failed',
          variant: 'destructive',
        })
      );
    });

    expect(defaultProps.onUpload).not.toHaveBeenCalled();
  });

  it('does not call onUpload when URL input is empty', async () => {
    const user = userEvent.setup();
    render(<FileUpload {...defaultProps} />);

    await user.click(screen.getByText('URL'));

    // Click Add without typing anything
    await user.click(screen.getByText('Add'));

    expect(defaultProps.onUpload).not.toHaveBeenCalled();
  });

  it('toggles URL input visibility on/off with URL button', async () => {
    const user = userEvent.setup();
    render(<FileUpload {...defaultProps} />);

    // Initially hidden
    expect(screen.queryByPlaceholderText('Enter file URL...')).not.toBeInTheDocument();

    // Click to show
    await user.click(screen.getByText('URL'));
    expect(screen.getByPlaceholderText('Enter file URL...')).toBeInTheDocument();

    // Click again to hide (toggle)
    await user.click(screen.getByText('URL'));
    expect(screen.queryByPlaceholderText('Enter file URL...')).not.toBeInTheDocument();
  });

  it('getFileIcon returns FileSpreadsheet for spreadsheet types', () => {
    expect(getFileIcon('application/vnd.ms-excel')).toBe(FileSpreadsheet);
    expect(getFileIcon('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBe(FileSpreadsheet);
    expect(getFileIcon('text/csv')).toBe(FileSpreadsheet);
  });

  it('getFileIcon returns FileArchive for compressed types', () => {
    expect(getFileIcon('application/x-zip-compressed')).toBe(FileArchive);
  });

  it('formatFileSize returns correct MB formatting for exact MB values', () => {
    expect(formatFileSize(1024 * 1024)).toBe('1.0 MB');
    expect(formatFileSize(5 * 1024 * 1024)).toBe('5.0 MB');
  });

  it('formatFileSize returns correct KB for exact 1024 bytes', () => {
    expect(formatFileSize(1024)).toBe('1.0 KB');
    expect(formatFileSize(10240)).toBe('10.0 KB');
  });

  it('hides URL input and clears it after successful URL submission', async () => {
    const user = userEvent.setup();
    render(<FileUpload {...defaultProps} />);

    await user.click(screen.getByText('URL'));
    const urlInput = screen.getByPlaceholderText('Enter file URL...');
    await user.type(urlInput, 'https://example.com/doc.pdf');
    await user.click(screen.getByText('Add'));

    // URL input should be hidden after submission
    expect(screen.queryByPlaceholderText('Enter file URL...')).not.toBeInTheDocument();
  });

  it('does nothing when file input change fires with no files', () => {
    render(<FileUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    // Fire change event with empty files array (e.g. user opens dialog then cancels)
    fireEvent.change(fileInput, { target: { files: [] } });

    // The guard `if (!file) return;` should trigger — no upload, no toast
    expect(mockUpload).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
    expect(defaultProps.onUpload).not.toHaveBeenCalled();
  });

  it('uses pageId in the storage path when provided', async () => {
    render(<FileUpload {...defaultProps} pageId="page-456" />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const validFile = new File(['pdf-content'], 'report.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(mockUpload).toHaveBeenCalled();
    });

    const uploadedFileName = mockUpload.mock.calls[0][0];
    expect(uploadedFileName).toMatch(/^page-456\//);
  });

  // --- Coverage: line 189 — upload error handler when upload throws an exception ---
  it('shows upload failed toast when supabase upload throws an exception', async () => {
    mockUpload.mockRejectedValue(new Error('Network error'));

    render(<FileUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const validFile = new File(['pdf-content'], 'report.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Upload failed',
          description: 'There was an error uploading your file.',
          variant: 'destructive',
        })
      );
    });

    expect(defaultProps.onUpload).not.toHaveBeenCalled();
  });

  // Coverage: line 189 — catch block when getUser itself throws
  it('shows upload failed toast when getUser throws an exception', async () => {
    mockGetUser.mockRejectedValue(new Error('Auth service down'));

    render(<FileUpload {...defaultProps} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    const validFile = new File(['pdf-content'], 'report.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Upload failed',
          variant: 'destructive',
        })
      );
    });

    expect(defaultProps.onUpload).not.toHaveBeenCalled();
  });
});
