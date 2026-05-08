import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MobileMenu } from '../MobileMenu';
import type { NavItem } from '../../NavigationHeader';

const makeNavItem = (overrides: Partial<NavItem> = {}): NavItem => ({
  id: 1,
  label: 'About',
  type: 'scroll',
  target: 'about',
  ...overrides,
});

const defaultProps = {
  textColor: '#FFFFFF',
  isPreview: false,
  onNavClick: vi.fn(),
  onClose: vi.fn(),
};

describe('MobileMenu', () => {
  it('renders flat menu items', () => {
    render(
      <MemoryRouter>
        <MobileMenu
          {...defaultProps}
          navItems={[
            makeNavItem({ id: 1, label: 'About' }),
            makeNavItem({ id: 2, label: 'Contact' }),
          ]}
        />
      </MemoryRouter>
    );
    expect(screen.getByText('About')).toBeDefined();
    expect(screen.getByText('Contact')).toBeDefined();
  });

  it('renders page-type items as links', () => {
    render(
      <MemoryRouter>
        <MobileMenu
          {...defaultProps}
          navItems={[makeNavItem({ id: 1, label: 'Gallery', type: 'page', target: '/gallery' })]}
        />
      </MemoryRouter>
    );
    const link = screen.getByText('Gallery');
    expect(link.closest('a')).not.toBeNull();
  });

  it('calls onNavClick and onClose when scroll item is clicked', () => {
    const onNavClick = vi.fn();
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <MobileMenu
          {...defaultProps}
          onNavClick={onNavClick}
          onClose={onClose}
          navItems={[makeNavItem({ id: 1, label: 'About', type: 'scroll', target: 'about' })]}
        />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByText('About'));
    expect(onNavClick).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('shows accordion toggle for items with children', () => {
    render(
      <MemoryRouter>
        <MobileMenu
          {...defaultProps}
          navItems={[
            makeNavItem({
              id: 1,
              label: 'Classes',
              type: 'page',
              target: '/classes',
              children: [
                makeNavItem({ id: 2, label: 'Salsa', type: 'page', target: '/salsa' }),
              ],
            }),
          ]}
        />
      </MemoryRouter>
    );
    // Parent item should be visible
    expect(screen.getByText('Classes')).toBeDefined();
    // Child should NOT be visible yet (accordion closed)
    expect(screen.queryByText('Salsa')).toBeNull();
  });

  it('expands accordion on toggle click to show children', () => {
    render(
      <MemoryRouter>
        <MobileMenu
          {...defaultProps}
          navItems={[
            makeNavItem({
              id: 1,
              label: 'Classes',
              type: 'page',
              target: '/classes',
              children: [
                makeNavItem({ id: 2, label: 'Salsa', type: 'page', target: '/salsa' }),
              ],
            }),
          ]}
        />
      </MemoryRouter>
    );
    // Click the accordion toggle button
    fireEvent.click(screen.getByText('Classes'));
    // Now child should be visible
    expect(screen.getByText('Salsa')).toBeDefined();
  });

  it('collapses accordion on second toggle click', () => {
    render(
      <MemoryRouter>
        <MobileMenu
          {...defaultProps}
          navItems={[
            makeNavItem({
              id: 1,
              label: 'Classes',
              type: 'page',
              target: '/classes',
              children: [
                makeNavItem({ id: 2, label: 'Salsa', type: 'page', target: '/salsa' }),
              ],
            }),
          ]}
        />
      </MemoryRouter>
    );
    const toggle = screen.getByText('Classes');
    fireEvent.click(toggle); // open
    expect(screen.getByText('Salsa')).toBeDefined();
    fireEvent.click(toggle); // close
    // Children of the accordion should be removed from DOM; but the parent self-link "Classes" appears inside the accordion too.
    // After closing, only one "Classes" should remain (the toggle)
    expect(screen.queryAllByText('Salsa')).toHaveLength(0);
  });

  it('uses onPreviewNavigate for page items in preview mode', () => {
    const onPreviewNavigate = vi.fn();
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <MobileMenu
          {...defaultProps}
          isPreview={true}
          onPreviewNavigate={onPreviewNavigate}
          onClose={onClose}
          navItems={[makeNavItem({ id: 1, label: 'Gallery', type: 'page', target: '/gallery' })]}
        />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByText('Gallery'));
    expect(onPreviewNavigate).toHaveBeenCalledWith('gallery');
    expect(onClose).toHaveBeenCalled();
  });

  it('applies text color style to items', () => {
    render(
      <MemoryRouter>
        <MobileMenu
          {...defaultProps}
          textColor="#00FF00"
          navItems={[makeNavItem({ id: 1, label: 'About' })]}
        />
      </MemoryRouter>
    );
    const button = screen.getByText('About');
    expect(button.style.color).toBeTruthy();
  });

  it('renders nested children recursively', () => {
    render(
      <MemoryRouter>
        <MobileMenu
          {...defaultProps}
          navItems={[
            makeNavItem({
              id: 1,
              label: 'Parent',
              type: 'page',
              target: '/parent',
              children: [
                makeNavItem({
                  id: 2,
                  label: 'Child',
                  type: 'page',
                  target: '/child',
                  children: [
                    makeNavItem({ id: 3, label: 'Grandchild', type: 'scroll', target: 'gc' }),
                  ],
                }),
              ],
            }),
          ]}
        />
      </MemoryRouter>
    );
    // Open first level
    fireEvent.click(screen.getByText('Parent'));
    // Child should now be a toggle with children
    expect(screen.getByText('Child')).toBeDefined();
    // Open second level
    fireEvent.click(screen.getByText('Child'));
    expect(screen.getByText('Grandchild')).toBeDefined();
  });

  it('calls onNavClick and onClose for scroll-type self-link in accordion', () => {
    const onNavClick = vi.fn();
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <MobileMenu
          {...defaultProps}
          onNavClick={onNavClick}
          onClose={onClose}
          navItems={[
            makeNavItem({
              id: 1,
              label: 'Classes',
              type: 'scroll',
              target: 'classes',
              children: [
                makeNavItem({ id: 2, label: 'Salsa', type: 'scroll', target: 'salsa' }),
              ],
            }),
          ]}
        />
      </MemoryRouter>
    );
    // Open accordion
    fireEvent.click(screen.getByText('Classes'));
    // Now "Classes" appears twice: once as the accordion toggle and once as the self-link
    const classesButtons = screen.getAllByText('Classes');
    // Click the self-link (second one)
    fireEvent.click(classesButtons[1]);
    expect(onNavClick).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('uses onPreviewNavigate for parent self-link in accordion (page type in preview)', () => {
    const onPreviewNavigate = vi.fn();
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <MobileMenu
          {...defaultProps}
          isPreview={true}
          onPreviewNavigate={onPreviewNavigate}
          onClose={onClose}
          navItems={[
            makeNavItem({
              id: 1,
              label: 'Classes',
              type: 'page',
              target: '/classes',
              children: [
                makeNavItem({ id: 2, label: 'Salsa', type: 'page', target: '/salsa' }),
              ],
            }),
          ]}
        />
      </MemoryRouter>
    );
    // Open accordion
    fireEvent.click(screen.getByText('Classes'));
    // Click the self-link (second "Classes" button)
    const classesButtons = screen.getAllByText('Classes');
    fireEvent.click(classesButtons[1]);
    expect(onPreviewNavigate).toHaveBeenCalledWith('classes');
    expect(onClose).toHaveBeenCalled();
  });

  it('renders Link for parent self-link in accordion (page type, not preview)', () => {
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <MobileMenu
          {...defaultProps}
          isPreview={false}
          onClose={onClose}
          navItems={[
            makeNavItem({
              id: 1,
              label: 'Classes',
              type: 'page',
              target: '/classes',
              children: [
                makeNavItem({ id: 2, label: 'Salsa', type: 'page', target: '/salsa' }),
              ],
            }),
          ]}
        />
      </MemoryRouter>
    );
    // Open accordion
    fireEvent.click(screen.getByText('Classes'));
    // The self-link for the parent should be a Link (anchor)
    const classesLinks = screen.getAllByText('Classes');
    const selfLink = classesLinks[1];
    expect(selfLink.closest('a')).not.toBeNull();
    // Click it and expect onClose
    fireEvent.click(selfLink);
    expect(onClose).toHaveBeenCalled();
  });

  it('calls onClose when a page-type leaf Link is clicked (non-preview, line 156)', () => {
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <MobileMenu
          {...defaultProps}
          isPreview={false}
          onClose={onClose}
          navItems={[makeNavItem({ id: 1, label: 'Gallery', type: 'page', target: '/gallery' })]}
        />
      </MemoryRouter>
    );
    const link = screen.getByText('Gallery');
    fireEvent.click(link);
    expect(onClose).toHaveBeenCalled();
  });

  it('renders page-type leaf as Link (not preview) at depth > 0', () => {
    render(
      <MemoryRouter>
        <MobileMenu
          {...defaultProps}
          isPreview={false}
          navItems={[
            makeNavItem({
              id: 1,
              label: 'Parent',
              type: 'page',
              target: '/parent',
              children: [
                makeNavItem({ id: 2, label: 'ChildPage', type: 'page', target: '/child-page' }),
              ],
            }),
          ]}
        />
      </MemoryRouter>
    );
    // Open accordion
    fireEvent.click(screen.getByText('Parent'));
    // The child page item at depth=1 should render as a Link
    const childPageLink = screen.getByText('ChildPage');
    expect(childPageLink.closest('a')).not.toBeNull();
  });
});
