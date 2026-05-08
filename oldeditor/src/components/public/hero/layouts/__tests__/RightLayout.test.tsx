import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RightLayout } from '../RightLayout';

const defaultProps = {
  heightClass: 'min-h-screen',
  showMediaCard: false,
  hasMedia: false,
  backgroundNode: <div data-testid="bg" />,
  heroLogoNode: <div data-testid="logo" />,
  textContentNodeRight: <div data-testid="text-right">Right Text</div>,
  mediaNode: <div data-testid="media" />,
  shadowNode: <div data-testid="shadow" />,
  scrollNode: <div data-testid="scroll" />,
};

describe('RightLayout', () => {
  it('renders text content and child nodes without media grid when showMediaCard is false', () => {
    render(<RightLayout {...defaultProps} />);
    expect(screen.getByText('Right Text')).toBeInTheDocument();
    expect(screen.getByTestId('bg')).toBeInTheDocument();
    expect(screen.getByTestId('logo')).toBeInTheDocument();
    expect(screen.getByTestId('shadow')).toBeInTheDocument();
    expect(screen.getByTestId('scroll')).toBeInTheDocument();
    // Should render in max-w-2xl ml-auto container, not grid
    expect(screen.queryByTestId('media')).not.toBeInTheDocument();
  });

  it('renders grid layout with media when showMediaCard and hasMedia are true', () => {
    render(<RightLayout {...defaultProps} showMediaCard={true} hasMedia={true} />);
    expect(screen.getByTestId('media')).toBeInTheDocument();
    expect(screen.getByText('Right Text')).toBeInTheDocument();
  });

  it('renders non-grid layout when showMediaCard is true but hasMedia is false', () => {
    render(<RightLayout {...defaultProps} showMediaCard={true} hasMedia={false} />);
    expect(screen.queryByTestId('media')).not.toBeInTheDocument();
    expect(screen.getByText('Right Text')).toBeInTheDocument();
  });

  it('applies the heightClass to the section element', () => {
    const { container } = render(<RightLayout {...defaultProps} />);
    const section = container.querySelector('section');
    expect(section).toHaveClass('min-h-screen');
  });
});
