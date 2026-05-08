import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TestimonialsSection } from '../TestimonialsSection';

describe('TestimonialsSection', () => {
  it('shows empty state when no testimonials', () => {
    render(<TestimonialsSection />);
    expect(screen.getByText('No testimonials added yet')).toBeDefined();
  });

  it('shows empty state for empty array', () => {
    render(<TestimonialsSection testimonials={[]} />);
    expect(screen.getByText('No testimonials added yet')).toBeDefined();
  });

  it('renders testimonial quote', () => {
    const testimonials = [{
      quote: 'Amazing experience!',
      authorName: 'Jane',
    }];
    render(<TestimonialsSection testimonials={testimonials as any} />);
    expect(screen.getByText(/Amazing experience/)).toBeDefined();
  });

  it('renders author name', () => {
    const testimonials = [{
      quote: 'Great!',
      authorName: 'John Doe',
    }];
    render(<TestimonialsSection testimonials={testimonials as any} />);
    expect(screen.getByText('John Doe')).toBeDefined();
  });

  it('renders author photo when provided', () => {
    const testimonials = [{
      quote: 'Love it',
      authorName: 'Jane',
      authorImage: 'photo.jpg',
    }];
    render(<TestimonialsSection testimonials={testimonials as any} />);
    const img = screen.getByRole('img');
    expect(img).toBeDefined();
  });

  it('renders multiple testimonials', () => {
    const testimonials = [
      { quote: 'First review', authorName: 'Person 1' },
      { quote: 'Second review', authorName: 'Person 2' },
    ];
    render(<TestimonialsSection testimonials={testimonials as any} />);
    expect(screen.getByText(/First review/)).toBeDefined();
    expect(screen.getByText(/Second review/)).toBeDefined();
  });

  it('renders star rating when testimonial has a rating (line 87-99)', () => {
    const testimonials = [{
      quote: 'Excellent service!',
      authorName: 'Alice',
      rating: 4,
    }];
    const { container } = render(<TestimonialsSection testimonials={testimonials as any} />);
    // Should render 5 stars total (rating component always shows 5)
    const stars = container.querySelectorAll('svg');
    expect(stars.length).toBe(5);
    // 4 filled stars (fill-yellow-400)
    const filledStars = container.querySelectorAll('.fill-yellow-400');
    expect(filledStars.length).toBe(4);
  });

  it('does not render stars when no rating is provided', () => {
    const testimonials = [{
      quote: 'Good stuff',
      authorName: 'Bob',
    }];
    const { container } = render(<TestimonialsSection testimonials={testimonials as any} />);
    // No stars should be rendered
    const filledStars = container.querySelectorAll('.fill-yellow-400');
    expect(filledStars.length).toBe(0);
  });

  it('renders author title when provided', () => {
    const testimonials = [{
      quote: 'Wonderful',
      authorName: 'Carol',
      authorTitle: 'Dance Instructor',
    }];
    render(<TestimonialsSection testimonials={testimonials as any} />);
    expect(screen.getByText('Dance Instructor')).toBeDefined();
  });

  it('renders initials when no authorImage is provided', () => {
    const testimonials = [{
      quote: 'Nice',
      authorName: 'David',
    }];
    render(<TestimonialsSection testimonials={testimonials as any} />);
    expect(screen.getByText('D')).toBeDefined();
  });

  it('applies effectiveColors styles', () => {
    const testimonials = [{
      quote: 'Styled review',
      authorName: 'Eve',
      rating: 5,
    }];
    const effectiveColors = {
      cardBackground: '#FFFFFF',
      text: '#000000',
      primary: '#3B82F6',
      secondaryText: '#6B7280',
      border: '#E5E7EB',
    };
    const { container } = render(
      <TestimonialsSection testimonials={testimonials as any} effectiveColors={effectiveColors} />
    );
    // Card should have background style
    const card = container.querySelector('.backdrop-blur-sm');
    expect(card).toHaveStyle({ backgroundColor: '#FFFFFF' });
  });
});
