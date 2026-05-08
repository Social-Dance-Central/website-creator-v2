import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { HeroTextContent } from '../HeroTextContent';

// Mock lucide-react icons used by HeroInfoLine (child)
vi.mock('lucide-react', () => ({
  Calendar: (props: any) => <span data-testid="calendar-icon" {...props} />,
  MapPin: (props: any) => <span data-testid="mappin-icon" {...props} />,
}));

// Mock Button component
vi.mock('@/components/ui/button', () => ({
  Button: ({ children, onClick, ...props }: any) => (
    <button onClick={onClick} {...props}>{children}</button>
  ),
}));

const defaultProps = {
  page: {
    title: 'Test Title',
    tagline: 'Test Tagline',
    location_text: 'New York',
    start_date: '2026-01-01',
    end_date: '2026-01-02',
    main_cta_label: 'Click Me',
  } as any,
  fontHeading: 'Arial',
  animationStyle: 'fade',
  getAnimationSpeedClass: () => 'speed-normal',
  getCtaAnimationClass: () => 'cta-anim',
  getButtonStyle: () => ({ backgroundColor: '#f00' }),
  handleCTA: vi.fn(),
  getSecondaryLink: () => undefined as any,
  handleSecondaryClick: vi.fn(),
  aligned: 'left' as const,
  showTitle: true,
  showTagline: true,
  showLocation: true,
  showDates: true,
};

describe('HeroTextContent', () => {
  it('renders title and tagline', () => {
    render(<HeroTextContent {...defaultProps} />);
    expect(screen.getByText('Test Title')).toBeInTheDocument();
    expect(screen.getByText('Test Tagline')).toBeInTheDocument();
  });

  it('renders with aligned="right" applying text-right class', () => {
    const { container } = render(<HeroTextContent {...defaultProps} aligned="right" />);
    expect(container.firstChild).toHaveClass('text-right');
  });

  it('renders with aligned="left" applying text-left class', () => {
    const { container } = render(<HeroTextContent {...defaultProps} aligned="left" />);
    expect(container.firstChild).toHaveClass('text-left');
  });

  it('hides title with sr-only when showTitle is false', () => {
    render(<HeroTextContent {...defaultProps} showTitle={false} />);
    const heading = screen.getByText('Test Title');
    expect(heading.className).toContain('sr-only');
  });

  it('hides tagline with sr-only when showTagline is false', () => {
    render(<HeroTextContent {...defaultProps} showTagline={false} />);
    const tagline = screen.getByText('Test Tagline');
    expect(tagline.className).toContain('sr-only');
  });

  it('renders CTA button and calls handleCTA on click', () => {
    const handleCTA = vi.fn();
    render(<HeroTextContent {...defaultProps} handleCTA={handleCTA} />);
    const btn = screen.getByText('Click Me');
    fireEvent.click(btn);
    expect(handleCTA).toHaveBeenCalled();
  });

  it('renders secondary link button when getSecondaryLink returns a link', () => {
    const handleSecondaryClick = vi.fn();
    const heroLink = { label: 'Secondary', target: 'https://example.com', type: 'url', showInHero: true };
    render(
      <HeroTextContent
        {...defaultProps}
        getSecondaryLink={() => heroLink}
        handleSecondaryClick={handleSecondaryClick}
      />
    );
    const secondaryBtn = screen.getByText('Secondary');
    fireEvent.click(secondaryBtn);
    expect(handleSecondaryClick).toHaveBeenCalledWith(heroLink);
  });

  it('does not render secondary link when getSecondaryLink returns undefined', () => {
    render(<HeroTextContent {...defaultProps} getSecondaryLink={() => undefined} />);
    expect(screen.queryByText('Secondary')).not.toBeInTheDocument();
  });

  it('does not render title when page.title is empty', () => {
    render(<HeroTextContent {...defaultProps} page={{ ...defaultProps.page, title: '' }} />);
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('does not render tagline when page.tagline is empty', () => {
    render(<HeroTextContent {...defaultProps} page={{ ...defaultProps.page, tagline: '' }} />);
    expect(screen.queryByText('Test Tagline')).not.toBeInTheDocument();
  });

  it('does not render CTA button when main_cta_label is empty', () => {
    render(<HeroTextContent {...defaultProps} page={{ ...defaultProps.page, main_cta_label: '' }} />);
    expect(screen.queryByText('Click Me')).not.toBeInTheDocument();
  });

  it('applies no animation class when animationStyle is "none"', () => {
    render(<HeroTextContent {...defaultProps} animationStyle="none" />);
    const heading = screen.getByText('Test Title');
    expect(heading.className).not.toContain('animate-fade-in-up');
  });

  it('applies animation class when animationStyle is not "none"', () => {
    render(<HeroTextContent {...defaultProps} animationStyle="fade" />);
    const heading = screen.getByText('Test Title');
    expect(heading.className).toContain('animate-fade-in-up');
  });

  it('renders with right alignment having ml-auto on tagline', () => {
    render(<HeroTextContent {...defaultProps} aligned="right" />);
    const tagline = screen.getByText('Test Tagline');
    expect(tagline.className).toContain('ml-auto');
  });
});
