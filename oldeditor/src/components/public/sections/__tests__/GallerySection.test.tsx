import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GallerySection } from '../GallerySection';

describe('GallerySection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows "No images added yet" when empty', () => {
    render(<GallerySection images={[]} />);
    expect(screen.getByText('No images added yet')).toBeInTheDocument();
  });

  it('renders grid of image thumbnails', () => {
    const images = [
      { url: 'img1.jpg', altText: 'Photo 1' },
      { url: 'img2.jpg', altText: 'Photo 2' },
      { url: 'img3.jpg', altText: 'Photo 3' },
    ];
    render(<GallerySection images={images} />);
    const imgs = screen.getAllByRole('img');
    expect(imgs).toHaveLength(3);
  });

  it('normalizes string[] images to GalleryImage[]', () => {
    render(<GallerySection images={['img1.jpg', 'img2.jpg']} />);
    const imgs = screen.getAllByRole('img');
    expect(imgs).toHaveLength(2);
    expect(imgs[0]).toHaveAttribute('alt', 'Gallery image 1');
    expect(imgs[1]).toHaveAttribute('alt', 'Gallery image 2');
  });

  it('opens lightbox when thumbnail clicked', async () => {
    const user = userEvent.setup();
    const images = [
      { url: 'img1.jpg', altText: 'Photo 1' },
      { url: 'img2.jpg', altText: 'Photo 2' },
    ];
    render(<GallerySection images={images} />);

    await user.click(screen.getAllByRole('img')[0]);

    // Lightbox rendered via portal to document.body
    const lightbox = document.body.querySelector('[aria-label="Close lightbox"]');
    expect(lightbox).toBeInTheDocument();
  });

  it('shows image counter in lightbox ("1 of 3")', async () => {
    const user = userEvent.setup();
    const images = [
      { url: 'img1.jpg', altText: 'Photo 1' },
      { url: 'img2.jpg', altText: 'Photo 2' },
      { url: 'img3.jpg', altText: 'Photo 3' },
    ];
    render(<GallerySection images={images} />);

    await user.click(screen.getAllByRole('img')[0]);

    expect(screen.getByText('1 of 3')).toBeInTheDocument();
  });

  it('shows close button in lightbox', async () => {
    const user = userEvent.setup();
    const images = [{ url: 'img1.jpg', altText: 'Photo 1' }];
    render(<GallerySection images={images} />);

    await user.click(screen.getByRole('img'));

    expect(screen.getByLabelText('Close lightbox')).toBeInTheDocument();
  });

  it('closes lightbox when close button clicked', async () => {
    const user = userEvent.setup();
    const images = [{ url: 'img1.jpg', altText: 'Photo 1' }];
    render(<GallerySection images={images} />);

    await user.click(screen.getByRole('img'));
    expect(screen.getByLabelText('Close lightbox')).toBeInTheDocument();

    await user.click(screen.getByLabelText('Close lightbox'));
    expect(screen.queryByLabelText('Close lightbox')).not.toBeInTheDocument();
  });

  it('shows next/previous buttons when multiple images', async () => {
    const user = userEvent.setup();
    const images = [
      { url: 'img1.jpg', altText: 'Photo 1' },
      { url: 'img2.jpg', altText: 'Photo 2' },
    ];
    render(<GallerySection images={images} />);

    await user.click(screen.getAllByRole('img')[0]);

    expect(screen.getByLabelText('Previous image')).toBeInTheDocument();
    expect(screen.getByLabelText('Next image')).toBeInTheDocument();
  });

  it('navigates to next image when next button clicked', async () => {
    const user = userEvent.setup();
    const images = [
      { url: 'img1.jpg', altText: 'Photo 1' },
      { url: 'img2.jpg', altText: 'Photo 2' },
      { url: 'img3.jpg', altText: 'Photo 3' },
    ];
    render(<GallerySection images={images} />);

    await user.click(screen.getAllByRole('img')[0]);
    expect(screen.getByText('1 of 3')).toBeInTheDocument();

    await user.click(screen.getByLabelText('Next image'));
    expect(screen.getByText('2 of 3')).toBeInTheDocument();
  });

  it('shows caption in lightbox when image has caption', async () => {
    const user = userEvent.setup();
    const images = [
      { url: 'img1.jpg', altText: 'Photo 1', caption: 'A beautiful sunset' },
    ];
    render(<GallerySection images={images} />);

    await user.click(screen.getByRole('img'));

    expect(screen.getByText('A beautiful sunset')).toBeInTheDocument();
  });

  // --- Coverage for uncovered lines ---

  it('closes lightbox on Escape key (lines 34-35)', async () => {
    const user = userEvent.setup();
    const images = [
      { url: 'img1.jpg', altText: 'Photo 1' },
      { url: 'img2.jpg', altText: 'Photo 2' },
    ];
    render(<GallerySection images={images} />);

    // Open lightbox
    await user.click(screen.getAllByRole('img')[0]);
    expect(screen.getByLabelText('Close lightbox')).toBeInTheDocument();

    // Press Escape
    fireEvent.keyDown(window, { key: 'Escape' });

    // Lightbox should be closed
    await waitFor(() => {
      expect(screen.queryByLabelText('Close lightbox')).not.toBeInTheDocument();
    });
  });

  it('navigates to previous image on ArrowLeft key (lines 36-37)', async () => {
    const user = userEvent.setup();
    const images = [
      { url: 'img1.jpg', altText: 'Photo 1' },
      { url: 'img2.jpg', altText: 'Photo 2' },
      { url: 'img3.jpg', altText: 'Photo 3' },
    ];
    render(<GallerySection images={images} />);

    // Open lightbox on the second image
    await user.click(screen.getAllByRole('img')[1]);
    expect(screen.getByText('2 of 3')).toBeInTheDocument();

    // Press ArrowLeft
    fireEvent.keyDown(window, { key: 'ArrowLeft' });

    await waitFor(() => {
      expect(screen.getByText('1 of 3')).toBeInTheDocument();
    });
  });

  it('navigates to next image on ArrowRight key (lines 38-39)', async () => {
    const user = userEvent.setup();
    const images = [
      { url: 'img1.jpg', altText: 'Photo 1' },
      { url: 'img2.jpg', altText: 'Photo 2' },
      { url: 'img3.jpg', altText: 'Photo 3' },
    ];
    render(<GallerySection images={images} />);

    // Open lightbox on the first image
    await user.click(screen.getAllByRole('img')[0]);
    expect(screen.getByText('1 of 3')).toBeInTheDocument();

    // Press ArrowRight
    fireEvent.keyDown(window, { key: 'ArrowRight' });

    await waitFor(() => {
      expect(screen.getByText('2 of 3')).toBeInTheDocument();
    });
  });

  it('goToPrevious wraps around to last image (lines 54-55)', async () => {
    const user = userEvent.setup();
    const images = [
      { url: 'img1.jpg', altText: 'Photo 1' },
      { url: 'img2.jpg', altText: 'Photo 2' },
      { url: 'img3.jpg', altText: 'Photo 3' },
    ];
    render(<GallerySection images={images} />);

    // Open lightbox on the first image
    await user.click(screen.getAllByRole('img')[0]);
    expect(screen.getByText('1 of 3')).toBeInTheDocument();

    // Press ArrowLeft to wrap around
    fireEvent.keyDown(window, { key: 'ArrowLeft' });

    await waitFor(() => {
      expect(screen.getByText('3 of 3')).toBeInTheDocument();
    });
  });

  it('goToNext wraps around to first image (lines 59-60)', async () => {
    const user = userEvent.setup();
    const images = [
      { url: 'img1.jpg', altText: 'Photo 1' },
      { url: 'img2.jpg', altText: 'Photo 2' },
      { url: 'img3.jpg', altText: 'Photo 3' },
    ];
    render(<GallerySection images={images} />);

    // Open lightbox on the last image
    await user.click(screen.getAllByRole('img')[2]);
    expect(screen.getByText('3 of 3')).toBeInTheDocument();

    // Press ArrowRight to wrap around
    fireEvent.keyDown(window, { key: 'ArrowRight' });

    await waitFor(() => {
      expect(screen.getByText('1 of 3')).toBeInTheDocument();
    });
  });

  it('previous button click navigates to previous image (lines 95-96)', async () => {
    const user = userEvent.setup();
    const images = [
      { url: 'img1.jpg', altText: 'Photo 1' },
      { url: 'img2.jpg', altText: 'Photo 2' },
      { url: 'img3.jpg', altText: 'Photo 3' },
    ];
    render(<GallerySection images={images} />);

    // Open lightbox on second image
    await user.click(screen.getAllByRole('img')[1]);
    expect(screen.getByText('2 of 3')).toBeInTheDocument();

    // Click the previous button
    await user.click(screen.getByLabelText('Previous image'));

    expect(screen.getByText('1 of 3')).toBeInTheDocument();
  });

  it('image click in lightbox stops propagation (line 111)', async () => {
    const user = userEvent.setup();
    const images = [
      { url: 'img1.jpg', altText: 'Photo 1' },
    ];
    render(<GallerySection images={images} />);

    // Open lightbox
    await user.click(screen.getByRole('img'));
    expect(screen.getByLabelText('Close lightbox')).toBeInTheDocument();

    // Click on the lightbox image itself (should not close lightbox due to stopPropagation)
    const lightboxImg = document.body.querySelector('figure img') as HTMLElement;
    expect(lightboxImg).not.toBeNull();
    fireEvent.click(lightboxImg);

    // Lightbox should still be open
    expect(screen.getByLabelText('Close lightbox')).toBeInTheDocument();
  });

  it('does not show caption when image has no caption', async () => {
    const user = userEvent.setup();
    const images = [
      { url: 'img1.jpg', altText: 'Photo 1' },
    ];
    render(<GallerySection images={images} />);

    await user.click(screen.getByRole('img'));

    // No figcaption should be rendered
    const figcaption = document.body.querySelector('figcaption');
    expect(figcaption).toBeNull();
  });

  it('sets body overflow to hidden when lightbox opens and restores on close', async () => {
    const user = userEvent.setup();
    const images = [
      { url: 'img1.jpg', altText: 'Photo 1' },
    ];
    render(<GallerySection images={images} />);

    // Open lightbox
    await user.click(screen.getByRole('img'));
    expect(document.body.style.overflow).toBe('hidden');

    // Close lightbox
    fireEvent.keyDown(window, { key: 'Escape' });

    await waitFor(() => {
      expect(document.body.style.overflow).toBe('');
    });
  });

  it('uses fallback alt text in lightbox when altText is empty string', async () => {
    const user = userEvent.setup();
    // normalizeImages fills empty altText with "Gallery image 1", so the || fallback
    // in the lightbox img (altText || `Gallery ${index + 1}`) uses "Gallery image 1"
    const images = [
      { url: 'img1.jpg', altText: '' },
    ];
    render(<GallerySection images={images} />);

    // Open lightbox
    await user.click(screen.getByRole('img'));

    const lightboxImg = document.body.querySelector('figure img') as HTMLImageElement;
    expect(lightboxImg).not.toBeNull();
    // normalizeImages replaces empty altText with "Gallery image 1"
    expect(lightboxImg.alt).toBe('Gallery image 1');
  });

  it('uses fallback alt text in grid thumbnail when altText is undefined', () => {
    // Pass GalleryImage objects where altText is undefined to trigger the || fallback
    // in the rendering: image.altText || `Gallery ${index + 1}`
    const images = [
      { url: 'img1.jpg' },
    ];
    render(<GallerySection images={images as any} />);

    const img = screen.getByRole('img');
    // normalizeImages fills missing altText with "Gallery image 1"
    expect(img.getAttribute('alt')).toBe('Gallery image 1');
  });

  it('does not show nav buttons when only one image in lightbox', async () => {
    const user = userEvent.setup();
    const images = [
      { url: 'img1.jpg', altText: 'Solo Photo' },
    ];
    render(<GallerySection images={images} />);

    await user.click(screen.getByRole('img'));

    expect(screen.queryByLabelText('Previous image')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Next image')).not.toBeInTheDocument();
  });

  it('applies half-width grid classes when isHalfWidth is true', () => {
    const images = [
      { url: 'img1.jpg', altText: 'Photo 1' },
      { url: 'img2.jpg', altText: 'Photo 2' },
    ];
    const { container } = render(<GallerySection images={images} isHalfWidth={true} />);
    const grid = container.querySelector('.grid');
    expect(grid?.className).toContain('grid-cols-2');
    expect(grid?.className).not.toContain('lg:grid-cols-4');
  });
});
