import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../RichTextEditor', () => ({
  RichTextEditor: ({ content, onChange, placeholder }: any) => (
    <input
      data-testid="rich-text-editor"
      value={content || ''}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
    />
  ),
}));

vi.mock('../../ImageUpload', () => ({
  ImageUpload: ({ value, onChange, label }: any) => (
    <div data-testid="image-upload">
      <span>{label}</span>
      <input
        data-testid="image-input"
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  ),
}));

import { TestimonialsEditor } from '../TestimonialsEditor';

describe('TestimonialsEditor', () => {
  const defaultProps = {
    testimonials: [] as any[],
    onChange: vi.fn(),
  };

  it('renders "Add Testimonial" button', () => {
    render(<TestimonialsEditor {...defaultProps} />);
    expect(screen.getByText('Add Testimonial')).toBeDefined();
  });

  it('calls onChange with new testimonial when add is clicked', async () => {
    const onChange = vi.fn();
    render(<TestimonialsEditor testimonials={[]} onChange={onChange} />);

    await userEvent.click(screen.getByText('Add Testimonial'));
    expect(onChange).toHaveBeenCalledWith([{ quote: '', authorName: '' }]);
  });

  it('appends to existing testimonials', async () => {
    const onChange = vi.fn();
    const testimonials = [{ quote: 'Great!', authorName: 'Alice' }];
    render(<TestimonialsEditor testimonials={testimonials} onChange={onChange} />);

    await userEvent.click(screen.getByText('Add Testimonial'));
    expect(onChange).toHaveBeenCalledWith([
      { quote: 'Great!', authorName: 'Alice' },
      { quote: '', authorName: '' },
    ]);
  });

  it('renders testimonial number labels', () => {
    const testimonials = [
      { quote: 'Quote 1', authorName: 'A' },
      { quote: 'Quote 2', authorName: 'B' },
    ];
    render(<TestimonialsEditor testimonials={testimonials} onChange={vi.fn()} />);
    expect(screen.getByText('Testimonial 1')).toBeDefined();
    expect(screen.getByText('Testimonial 2')).toBeDefined();
  });

  it('renders author name input with value', () => {
    const testimonials = [{ quote: 'Nice', authorName: 'John Doe' }];
    render(<TestimonialsEditor testimonials={testimonials} onChange={vi.fn()} />);
    expect(screen.getByDisplayValue('John Doe')).toBeDefined();
  });

  it('renders title/role input', () => {
    const testimonials = [{ quote: 'Nice', authorName: 'John', authorTitle: 'Dance Instructor' }];
    render(<TestimonialsEditor testimonials={testimonials} onChange={vi.fn()} />);
    expect(screen.getByDisplayValue('Dance Instructor')).toBeDefined();
  });

  it('calls onChange when author name changes', async () => {
    const onChange = vi.fn();
    const testimonials = [{ quote: 'Nice', authorName: '' }];
    render(<TestimonialsEditor testimonials={testimonials} onChange={onChange} />);

    const nameInput = screen.getByPlaceholderText('John Doe');
    await userEvent.type(nameInput, 'A');
    expect(onChange).toHaveBeenCalled();
    const lastCall = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    expect(lastCall[0].authorName).toBe('A');
  });

  it('calls onChange when role/title changes', async () => {
    const onChange = vi.fn();
    const testimonials = [{ quote: 'Nice', authorName: 'John', authorTitle: '' }];
    render(<TestimonialsEditor testimonials={testimonials} onChange={onChange} />);

    const roleInput = screen.getByPlaceholderText('Dance Instructor');
    await userEvent.type(roleInput, 'T');
    expect(onChange).toHaveBeenCalled();
    const lastCall = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    expect(lastCall[0].authorTitle).toBe('T');
  });

  it('renders RichTextEditor for quote', () => {
    const testimonials = [{ quote: '<p>Awesome class!</p>', authorName: 'Alice' }];
    render(<TestimonialsEditor testimonials={testimonials} onChange={vi.fn()} />);
    const editor = screen.getByTestId('rich-text-editor');
    expect((editor as HTMLInputElement).value).toBe('<p>Awesome class!</p>');
  });

  it('renders 5 star rating buttons per testimonial', () => {
    const testimonials = [{ quote: 'Nice', authorName: 'A' }];
    render(<TestimonialsEditor testimonials={testimonials} onChange={vi.fn()} />);
    expect(screen.getByText("Rating (optional)")).toBeDefined();
    const starButtons = screen.getAllByRole('button').filter(
      (btn) => btn.className.includes('hover:scale-110')
    );
    expect(starButtons.length).toBe(5);
  });

  it('sets rating when star is clicked', async () => {
    const onChange = vi.fn();
    const testimonials = [{ quote: 'Nice', authorName: 'A' }];
    render(<TestimonialsEditor testimonials={testimonials} onChange={onChange} />);

    const starButtons = screen.getAllByRole('button').filter(
      (btn) => btn.className.includes('hover:scale-110')
    );
    await userEvent.click(starButtons[2]); // Click 3rd star
    const lastCall = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    expect(lastCall[0].rating).toBe(3);
  });

  it('clears rating when same star is clicked again', async () => {
    const onChange = vi.fn();
    const testimonials = [{ quote: 'Nice', authorName: 'A', rating: 3 }];
    render(<TestimonialsEditor testimonials={testimonials} onChange={onChange} />);

    const starButtons = screen.getAllByRole('button').filter(
      (btn) => btn.className.includes('hover:scale-110')
    );
    await userEvent.click(starButtons[2]); // Click 3rd star again to clear
    const lastCall = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    expect(lastCall[0].rating).toBeUndefined();
  });

  it('renders ImageUpload for author photo', () => {
    const testimonials = [{ quote: 'Nice', authorName: 'A' }];
    render(<TestimonialsEditor testimonials={testimonials} onChange={vi.fn()} />);
    expect(screen.getByTestId('image-upload')).toBeDefined();
    expect(screen.getByText('Author Photo (optional)')).toBeDefined();
  });

  it('removes a testimonial when trash button is clicked', async () => {
    const onChange = vi.fn();
    const testimonials = [
      { quote: 'Q1', authorName: 'A1' },
      { quote: 'Q2', authorName: 'A2' },
    ];
    render(<TestimonialsEditor testimonials={testimonials} onChange={onChange} />);

    const removeButtons = screen.getAllByRole('button').filter(
      (btn) => btn.className.includes('destructive')
    );
    expect(removeButtons.length).toBe(2);

    await userEvent.click(removeButtons[0]);
    expect(onChange).toHaveBeenCalledWith([{ quote: 'Q2', authorName: 'A2' }]);
  });

  it('renders with undefined testimonials defaulting to empty', () => {
    render(<TestimonialsEditor onChange={vi.fn()} />);
    expect(screen.getByText('Add Testimonial')).toBeDefined();
  });

  it('calls onChange when quote RichTextEditor changes (line 59)', () => {
    const onChange = vi.fn();
    const testimonials = [{ quote: '<p>Old quote</p>', authorName: 'Alice' }];
    render(<TestimonialsEditor testimonials={testimonials} onChange={onChange} />);
    const editor = screen.getByTestId('rich-text-editor');
    // Use fireEvent to directly set the value (simulates RichTextEditor onChange)
    fireEvent.change(editor, { target: { value: 'New quote' } });
    expect(onChange).toHaveBeenCalled();
    const lastCall = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    expect(lastCall[0].quote).toBe('New quote');
  });

  it('calls onChange when author image changes (line 113)', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const testimonials = [{ quote: 'Nice', authorName: 'Bob', authorImage: '' }];
    render(<TestimonialsEditor testimonials={testimonials} onChange={onChange} />);
    const imageInput = screen.getByTestId('image-input');
    await user.click(imageInput);
    await user.paste('https://photo.jpg');
    expect(onChange).toHaveBeenCalled();
    const lastCall = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    expect(lastCall[0].authorImage).toBe('https://photo.jpg');
  });
});
