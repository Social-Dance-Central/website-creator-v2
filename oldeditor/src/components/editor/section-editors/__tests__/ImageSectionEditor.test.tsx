import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../ImageUpload', () => ({
  ImageUpload: ({ onChange, value }: any) => (
    <div data-testid="image-upload">
      <span>{value || 'no-image'}</span>
      <button onClick={() => onChange('uploaded-image-url')}>Upload</button>
    </div>
  ),
}));

import { ImageSectionEditor } from '../ImageSectionEditor';

describe('ImageSectionEditor', () => {
  const defaultOnChange = vi.fn();

  const defaultProps = {
    image: 'https://example.com/photo.jpg',
    caption: 'A beautiful dance photo',
    altText: 'Dancers performing',
    onChange: defaultOnChange,
  };

  beforeEach(() => {
    defaultOnChange.mockClear();
  });

  it('renders key labels', () => {
    render(<ImageSectionEditor {...defaultProps} />);
    expect(screen.getByText('Caption (optional)')).toBeDefined();
    expect(screen.getByText('Alt Text')).toBeDefined();
  });

  it('renders image upload component', () => {
    render(<ImageSectionEditor {...defaultProps} />);
    expect(screen.getByTestId('image-upload')).toBeDefined();
  });

  it('renders inputs with values', () => {
    render(<ImageSectionEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('A beautiful dance photo')).toBeDefined();
    expect(screen.getByDisplayValue('Dancers performing')).toBeDefined();
  });

  it('calls onChange when caption changes', async () => {
    render(<ImageSectionEditor {...defaultProps} />);
    const input = screen.getByDisplayValue('A beautiful dance photo');
    await userEvent.clear(input);
    await userEvent.type(input, 'New caption');
    expect(defaultOnChange).toHaveBeenCalledWith('caption', expect.any(String));
  });

  it('calls onChange when alt text changes', async () => {
    render(<ImageSectionEditor {...defaultProps} />);
    const input = screen.getByDisplayValue('Dancers performing');
    await userEvent.clear(input);
    await userEvent.type(input, 'New alt');
    expect(defaultOnChange).toHaveBeenCalledWith('altText', expect.any(String));
  });

  it('calls onChange when image is uploaded', async () => {
    render(<ImageSectionEditor {...defaultProps} />);
    const uploadBtn = screen.getByText('Upload');
    await userEvent.click(uploadBtn);
    expect(defaultOnChange).toHaveBeenCalledWith('image', 'uploaded-image-url');
  });

  it('renders with empty defaults', () => {
    render(<ImageSectionEditor onChange={defaultOnChange} />);
    expect(screen.getByText('Caption (optional)')).toBeDefined();
    expect(screen.getByText('Alt Text')).toBeDefined();
    expect(screen.getByText('no-image')).toBeDefined();
  });
});
