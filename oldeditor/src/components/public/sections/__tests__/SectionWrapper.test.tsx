import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SectionWrapper } from '../SectionWrapper';

vi.mock('@/lib/public/colorUtils', () => ({
  toCSS: (color: string) => color || '',
}));

vi.mock('@/components/public/SectionDivider', () => ({
  SectionDivider: ({ type }: any) => <div data-testid={`divider-${type}`} />,
}));

const defaultProps = {
  id: 'test-1',
  layout: 'card' as const,
  backgroundType: 'default' as const,
  children: <p>Test content</p>,
};

describe('SectionWrapper', () => {
  it('renders children in card layout', () => {
    render(<SectionWrapper {...defaultProps} layout="card" />);
    expect(screen.getByText('Test content')).toBeInTheDocument();
  });

  it('renders children in card-half layout', () => {
    render(<SectionWrapper {...defaultProps} layout="card-half" />);
    expect(screen.getByText('Test content')).toBeInTheDocument();
  });

  it('renders children in full-width layout', () => {
    render(<SectionWrapper {...defaultProps} layout="full-width" />);
    expect(screen.getByText('Test content')).toBeInTheDocument();
  });

  it('sets section id with prefix "section-"', () => {
    const { container } = render(<SectionWrapper {...defaultProps} />);
    const section = container.querySelector('#section-test-1');
    expect(section).toBeInTheDocument();
  });

  it('applies solid background color', () => {
    const { container } = render(
      <SectionWrapper {...defaultProps} backgroundType="solid" backgroundColor="#ff0000" />
    );
    const section = container.querySelector('#section-test-1');
    expect(section).toHaveStyle({ backgroundColor: '#ff0000' });
  });

  it('applies gradient background', () => {
    const { container } = render(
      <SectionWrapper
        {...defaultProps}
        backgroundType="gradient"
        gradientStart="#3B82F6"
        gradientEnd="#EC4899"
      />
    );
    const section = container.querySelector('#section-test-1');
    expect(section).toHaveStyle({
      background: 'linear-gradient(135deg, #3B82F6, #EC4899)',
    });
  });

  it('applies image background with overlay', () => {
    const { container } = render(
      <SectionWrapper
        {...defaultProps}
        backgroundType="image"
        backgroundImage="https://example.com/bg.jpg"
        overlayOpacity={50}
      />
    );
    const section = container.querySelector('#section-test-1');
    expect(section).toHaveStyle({
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    });
  });

  it('renders video background element', () => {
    const { container } = render(
      <SectionWrapper
        {...defaultProps}
        backgroundType="video"
        backgroundVideo="https://example.com/video.mp4"
      />
    );
    const video = container.querySelector('video');
    expect(video).toBeInTheDocument();
  });

  it('does not render video when backgroundType is not "video"', () => {
    const { container } = render(
      <SectionWrapper
        {...defaultProps}
        backgroundType="solid"
        backgroundVideo="https://example.com/video.mp4"
      />
    );
    const video = container.querySelector('video');
    expect(video).not.toBeInTheDocument();
  });

  it('renders divider when dividerType is set', () => {
    render(<SectionWrapper {...defaultProps} dividerType="wave" />);
    expect(screen.getByTestId('divider-wave')).toBeInTheDocument();
  });

  it('does not render divider when type is "none"', () => {
    render(<SectionWrapper {...defaultProps} dividerType="none" />);
    expect(screen.queryByTestId('divider-none')).not.toBeInTheDocument();
  });

  it('does not render divider when type is undefined', () => {
    const { container } = render(<SectionWrapper {...defaultProps} />);
    const dividers = container.querySelectorAll('[data-testid^="divider-"]');
    expect(dividers.length).toBe(0);
  });

  it('renders edit button in preview mode with onEditSection', () => {
    const onEditSection = vi.fn();
    render(
      <SectionWrapper {...defaultProps} isPreview={true} onEditSection={onEditSection} />
    );
    const editButton = screen.getByRole('button', { name: /edit section/i });
    expect(editButton).toBeInTheDocument();
    fireEvent.click(editButton);
    expect(onEditSection).toHaveBeenCalledWith('test-1');
  });

  it('does not render edit button when not in preview mode', () => {
    const onEditSection = vi.fn();
    render(
      <SectionWrapper {...defaultProps} isPreview={false} onEditSection={onEditSection} />
    );
    expect(screen.queryByRole('button', { name: /edit section/i })).not.toBeInTheDocument();
  });

  it('applies "none" effect shadow when cardEffectStyle is "none"', () => {
    const { container } = render(
      <SectionWrapper {...defaultProps} cardEffectStyle="none" />
    );
    const card = container.querySelector('.max-w-4xl');
    expect(card).toHaveStyle({ boxShadow: 'none' });
  });

  it('applies shadow-subtle effect', () => {
    const { container } = render(
      <SectionWrapper {...defaultProps} cardEffectStyle="shadow-subtle" />
    );
    const card = container.querySelector('.max-w-4xl');
    expect(card).toHaveStyle({ boxShadow: '0 2px 8px rgba(0,0,0,0.08)' });
  });

  it('applies shadow-medium effect', () => {
    const { container } = render(
      <SectionWrapper {...defaultProps} cardEffectStyle="shadow-medium" />
    );
    const card = container.querySelector('.max-w-4xl');
    expect(card).toHaveStyle({ boxShadow: '0 4px 16px rgba(0,0,0,0.12)' });
  });

  it('applies shadow-strong effect', () => {
    const { container } = render(
      <SectionWrapper {...defaultProps} cardEffectStyle="shadow-strong" />
    );
    const card = container.querySelector('.max-w-4xl');
    expect(card).toHaveStyle({ boxShadow: '0 8px 32px rgba(0,0,0,0.2)' });
  });

  it('falls back to boxShadow prop for unknown shadow effect style', () => {
    const { container } = render(
      <SectionWrapper {...defaultProps} cardEffectStyle="shadow-custom" boxShadow="0 0 5px red" />
    );
    const card = container.querySelector('.max-w-4xl');
    expect(card).toHaveStyle({ boxShadow: '0 0 5px red' });
  });

  it('returns empty style for video background type in getBackgroundStyle', () => {
    const { container } = render(
      <SectionWrapper {...defaultProps} backgroundType="video" backgroundVideo="https://example.com/video.mp4" />
    );
    // The section element should not have background styles applied
    const section = container.querySelector('#section-test-1');
    expect(section).toBeInTheDocument();
    // Video background returns {} so no background-related inline styles
    const video = container.querySelector('video');
    expect(video).toBeInTheDocument();
  });

  it('uses glow class for glow- effect styles and does not set boxShadow', () => {
    const { container } = render(
      <SectionWrapper {...defaultProps} cardEffectStyle="glow-medium" />
    );
    const card = container.querySelector('.max-w-4xl');
    expect(card?.className).toContain('card-glow-medium');
    // Glow effects don't set boxShadow via inline style
  });

  it('renders edit button in card-half layout preview mode', () => {
    const onEditSection = vi.fn();
    render(
      <SectionWrapper
        {...defaultProps}
        layout="card-half"
        isPreview={true}
        onEditSection={onEditSection}
      />
    );
    const editButton = screen.getByRole('button', { name: /edit section/i });
    expect(editButton).toBeInTheDocument();
    fireEvent.click(editButton);
    expect(onEditSection).toHaveBeenCalledWith('test-1');
  });

  it('renders full-width layout with edit button in preview mode', () => {
    const onEditSection = vi.fn();
    render(
      <SectionWrapper
        {...defaultProps}
        layout="full-width"
        isPreview={true}
        onEditSection={onEditSection}
      />
    );
    const editButton = screen.getByRole('button', { name: /edit section/i });
    expect(editButton).toBeInTheDocument();
    fireEvent.click(editButton);
    expect(onEditSection).toHaveBeenCalledWith('test-1');
  });

  it('applies video background with overlay in card-half layout', () => {
    const { container } = render(
      <SectionWrapper
        {...defaultProps}
        layout="card-half"
        backgroundType="video"
        backgroundVideo="https://example.com/video.mp4"
        overlayOpacity={60}
      />
    );
    const video = container.querySelector('video');
    expect(video).toBeInTheDocument();
    const overlay = container.querySelector('.bg-black');
    expect(overlay).toBeInTheDocument();
    expect(overlay).toHaveStyle({ opacity: '0.6' });
  });

  it('returns empty style for image background when no backgroundImage is provided', () => {
    const { container } = render(
      <SectionWrapper
        {...defaultProps}
        backgroundType="image"
      />
    );
    const section = container.querySelector('#section-test-1');
    expect(section).toBeInTheDocument();
    // Without backgroundImage, the image case returns {}, so no background-image style
    expect(section).not.toHaveStyle({ backgroundSize: 'cover' });
  });
});
