import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../FileUpload', () => ({
  FileUpload: ({ onUpload }: any) => (
    <button
      data-testid="file-upload"
      onClick={() =>
        onUpload({
          name: 'doc.pdf',
          fileName: 'doc.pdf',
          fileSize: 1024,
          fileType: 'application/pdf',
          url: 'https://example.com/doc.pdf',
        })
      }
    >
      Upload
    </button>
  ),
  getFileIcon: () => ({ className }: any) => <span className={className}>icon</span>,
  formatFileSize: (size: number) => size + ' bytes',
}));

import { DownloadsEditor } from '../DownloadsEditor';

describe('DownloadsEditor', () => {
  const defaultFiles = [
    {
      url: 'https://example.com/file1.pdf',
      name: 'Schedule',
      fileName: 'schedule.pdf',
      fileSize: 2048,
      fileType: 'application/pdf',
      description: 'Event schedule',
    },
  ];

  const defaultProps = {
    files: defaultFiles,
    onChange: vi.fn(),
  };

  it('renders the label', () => {
    render(<DownloadsEditor {...defaultProps} />);
    expect(screen.getByText('Downloadable Files')).toBeDefined();
  });

  it('renders file name and size', () => {
    render(<DownloadsEditor {...defaultProps} />);
    expect(screen.getByText('schedule.pdf')).toBeDefined();
    expect(screen.getByText('2048 bytes')).toBeDefined();
  });

  it('renders display name input', () => {
    render(<DownloadsEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('Schedule')).toBeDefined();
  });

  it('renders description textarea', () => {
    render(<DownloadsEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('Event schedule')).toBeDefined();
  });

  it('renders file icon', () => {
    render(<DownloadsEditor {...defaultProps} />);
    expect(screen.getByText('icon')).toBeDefined();
  });

  it('calls onChange when display name is updated', async () => {
    const onChange = vi.fn();
    render(<DownloadsEditor files={defaultFiles} onChange={onChange} />);
    const nameInput = screen.getByDisplayValue('Schedule');
    await userEvent.type(nameInput, '!');
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ name: 'Schedule!' }),
    ]);
  });

  it('calls onChange when description is updated', async () => {
    const onChange = vi.fn();
    render(<DownloadsEditor files={defaultFiles} onChange={onChange} />);
    const descInput = screen.getByDisplayValue('Event schedule');
    await userEvent.type(descInput, '!');
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ description: 'Event schedule!' }),
    ]);
  });

  it('calls onChange when remove button is clicked', async () => {
    const onChange = vi.fn();
    render(<DownloadsEditor files={defaultFiles} onChange={onChange} />);
    const removeButtons = screen.getAllByRole('button').filter(
      (btn) => !btn.textContent?.includes('Upload')
    );
    await userEvent.click(removeButtons[0]);
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('calls onChange when file is uploaded', async () => {
    const onChange = vi.fn();
    render(<DownloadsEditor files={[]} onChange={onChange} />);
    await userEvent.click(screen.getByTestId('file-upload'));
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({
        name: 'doc.pdf',
        url: 'https://example.com/doc.pdf',
        description: '',
      }),
    ]);
  });

  it('renders with empty files', () => {
    render(<DownloadsEditor files={[]} onChange={vi.fn()} />);
    expect(screen.getByText('Downloadable Files')).toBeDefined();
    expect(screen.getByTestId('file-upload')).toBeDefined();
  });

  it('renders with undefined files (defaults to empty)', () => {
    render(<DownloadsEditor onChange={vi.fn()} />);
    expect(screen.getByText('Downloadable Files')).toBeDefined();
  });

  it('hides file size when fileSize is 0', () => {
    const files = [
      {
        url: 'https://example.com/f.pdf',
        name: 'File',
        fileName: 'f.pdf',
        fileSize: 0,
        fileType: 'application/pdf',
        description: '',
      },
    ];
    render(<DownloadsEditor files={files} onChange={vi.fn()} />);
    expect(screen.queryByText('0 bytes')).toBeNull();
  });
});
