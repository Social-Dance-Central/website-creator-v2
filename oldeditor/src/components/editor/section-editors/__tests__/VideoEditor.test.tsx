import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../VideoUpload', () => ({
  VideoUpload: ({ onChange }: any) => (
    <div data-testid="video-upload">
      <button onClick={() => onChange('uploaded-url')}>Upload</button>
    </div>
  ),
}));

// Mock Radix Select to work in jsdom
vi.mock('@/components/ui/select', () => ({
  Select: ({ value, onValueChange, children }: any) => (
    <select data-testid="video-source-select" value={value} onChange={(e: any) => onValueChange?.(e.target.value)}>
      {children}
    </select>
  ),
  SelectTrigger: ({ children }: any) => <>{children}</>,
  SelectValue: ({ placeholder }: any) => <span>{placeholder}</span>,
  SelectContent: ({ children }: any) => <>{children}</>,
  SelectItem: ({ value, children }: any) => <option value={value}>{children}</option>,
}));

import { VideoEditor } from '../VideoEditor';

describe('VideoEditor', () => {
  const defaultOnChange = vi.fn();

  const defaultProps = {
    videoType: 'youtube',
    videoUrl: 'https://youtube.com/watch?v=abc123',
    caption: 'My video caption',
    onChange: defaultOnChange,
  };

  beforeEach(() => {
    defaultOnChange.mockClear();
  });

  it('renders key labels', () => {
    render(<VideoEditor {...defaultProps} />);
    expect(screen.getByText('Video Source')).toBeDefined();
    expect(screen.getByText('YouTube URL')).toBeDefined();
    expect(screen.getByText('Caption (optional)')).toBeDefined();
  });

  it('renders inputs with values', () => {
    render(<VideoEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('https://youtube.com/watch?v=abc123')).toBeDefined();
    expect(screen.getByDisplayValue('My video caption')).toBeDefined();
  });

  it('calls onChange when URL changes', async () => {
    render(<VideoEditor {...defaultProps} />);
    const input = screen.getByDisplayValue('https://youtube.com/watch?v=abc123');
    await userEvent.clear(input);
    await userEvent.type(input, 'https://youtube.com/watch?v=xyz');
    expect(defaultOnChange).toHaveBeenCalledWith('videoUrl', expect.any(String));
  });

  it('calls onChange when caption changes', async () => {
    render(<VideoEditor {...defaultProps} />);
    const textarea = screen.getByDisplayValue('My video caption');
    await userEvent.clear(textarea);
    await userEvent.type(textarea, 'New caption');
    expect(defaultOnChange).toHaveBeenCalledWith('caption', expect.any(String));
  });

  it('shows Vimeo URL label for vimeo type', () => {
    render(<VideoEditor {...defaultProps} videoType="vimeo" videoUrl="https://vimeo.com/123" />);
    expect(screen.getByText('Vimeo URL')).toBeDefined();
  });

  it('shows video upload component for upload type', () => {
    render(<VideoEditor {...defaultProps} videoType="upload" />);
    expect(screen.getByTestId('video-upload')).toBeDefined();
  });

  it('calls onChange when video is uploaded', async () => {
    render(<VideoEditor {...defaultProps} videoType="upload" />);
    const uploadBtn = screen.getByText('Upload');
    await userEvent.click(uploadBtn);
    expect(defaultOnChange).toHaveBeenCalledWith('videoUrl', 'uploaded-url');
  });

  it('renders with empty defaults', () => {
    render(<VideoEditor onChange={defaultOnChange} />);
    expect(screen.getByText('Video Source')).toBeDefined();
    expect(screen.getByText('YouTube URL')).toBeDefined();
  });

  it('calls onChange with videoType when source select changes (line 21)', () => {
    render(<VideoEditor {...defaultProps} />);
    const select = screen.getByTestId('video-source-select');
    fireEvent.change(select, { target: { value: 'vimeo' } });
    expect(defaultOnChange).toHaveBeenCalledWith('videoType', 'vimeo');
  });
});
