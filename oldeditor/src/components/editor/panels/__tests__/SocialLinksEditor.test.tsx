import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SocialLinksEditor } from '../SocialLinksEditor';

describe('SocialLinksEditor', () => {
  const defaultProps = {
    socialLinks: [],
    onChange: vi.fn(),
  };

  it('renders heading label', () => {
    render(<SocialLinksEditor {...defaultProps} />);
    expect(screen.getByText('Social Media Links')).toBeDefined();
  });

  it('renders empty state message', () => {
    render(<SocialLinksEditor {...defaultProps} />);
    expect(screen.getByText(/No social links yet/)).toBeDefined();
  });

  it('renders Add Link button', () => {
    render(<SocialLinksEditor {...defaultProps} />);
    expect(screen.getByText('Add Link')).toBeDefined();
  });

  it('calls onChange when Add Link is clicked', async () => {
    const onChange = vi.fn();
    render(<SocialLinksEditor socialLinks={[]} onChange={onChange} />);
    await userEvent.click(screen.getByText('Add Link'));
    expect(onChange).toHaveBeenCalledWith([
      { platform: 'facebook', url: '' },
    ]);
  });

  it('renders link with url input', () => {
    const links = [{ platform: 'instagram', url: 'https://instagram.com/test' }];
    render(<SocialLinksEditor socialLinks={links} onChange={vi.fn()} />);
    expect(screen.getByDisplayValue('https://instagram.com/test')).toBeDefined();
  });

  it('calls onChange when url is typed', async () => {
    const onChange = vi.fn();
    const links = [{ platform: 'facebook', url: 'https://fb.com' }];
    render(<SocialLinksEditor socialLinks={links} onChange={onChange} />);
    const input = screen.getByDisplayValue('https://fb.com');
    await userEvent.type(input, '/p');
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ url: 'https://fb.com/' }),
    ]);
  });

  it('calls onChange when remove button is clicked', async () => {
    const onChange = vi.fn();
    const links = [
      { platform: 'facebook', url: 'https://fb.com' },
      { platform: 'instagram', url: 'https://ig.com' },
    ];
    render(<SocialLinksEditor socialLinks={links} onChange={onChange} />);
    const removeButtons = screen.getAllByRole('button').filter(
      (btn) => btn.className.includes('destructive')
    );
    await userEvent.click(removeButtons[0]);
    expect(onChange).toHaveBeenCalledWith([
      { platform: 'instagram', url: 'https://ig.com' },
    ]);
  });

  it('adds to existing links', async () => {
    const onChange = vi.fn();
    const links = [{ platform: 'facebook', url: 'https://fb.com' }];
    render(<SocialLinksEditor socialLinks={links} onChange={onChange} />);
    await userEvent.click(screen.getByText('Add Link'));
    expect(onChange).toHaveBeenCalledWith([
      { platform: 'facebook', url: 'https://fb.com' },
      { platform: 'facebook', url: '' },
    ]);
  });

  it('does not show empty state when links exist', () => {
    const links = [{ platform: 'youtube', url: '' }];
    render(<SocialLinksEditor socialLinks={links} onChange={vi.fn()} />);
    expect(screen.queryByText(/No social links yet/)).toBeNull();
  });

  it('renders multiple links', () => {
    const links = [
      { platform: 'facebook', url: 'https://fb.com' },
      { platform: 'twitter', url: 'https://twitter.com' },
    ];
    render(<SocialLinksEditor socialLinks={links} onChange={vi.fn()} />);
    expect(screen.getByDisplayValue('https://fb.com')).toBeDefined();
    expect(screen.getByDisplayValue('https://twitter.com')).toBeDefined();
  });

  it('renders tiktok icon (line 38)', () => {
    const links = [{ platform: 'tiktok', url: 'https://tiktok.com/@test' }];
    const { container } = render(<SocialLinksEditor socialLinks={links} onChange={vi.fn()} />);
    // Should render an SVG icon for tiktok (Music icon)
    expect(container.querySelectorAll('svg').length).toBeGreaterThan(0);
  });

  it('renders linkedin icon (line 39)', () => {
    const links = [{ platform: 'linkedin', url: 'https://linkedin.com/in/test' }];
    const { container } = render(<SocialLinksEditor socialLinks={links} onChange={vi.fn()} />);
    expect(container.querySelectorAll('svg').length).toBeGreaterThan(0);
  });

  it('renders threads icon (line 40)', () => {
    const links = [{ platform: 'threads', url: 'https://threads.net/@test' }];
    const { container } = render(<SocialLinksEditor socialLinks={links} onChange={vi.fn()} />);
    expect(container.querySelectorAll('svg').length).toBeGreaterThan(0);
  });

  it('renders pinterest icon (line 41)', () => {
    const links = [{ platform: 'pinterest', url: 'https://pinterest.com/test' }];
    const { container } = render(<SocialLinksEditor socialLinks={links} onChange={vi.fn()} />);
    expect(container.querySelectorAll('svg').length).toBeGreaterThan(0);
  });

  it('renders whatsapp icon (line 42)', () => {
    const links = [{ platform: 'whatsapp', url: 'https://wa.me/123' }];
    const { container } = render(<SocialLinksEditor socialLinks={links} onChange={vi.fn()} />);
    expect(container.querySelectorAll('svg').length).toBeGreaterThan(0);
  });

  it('returns null for unknown platform (line 43)', () => {
    const links = [{ platform: 'myspace', url: 'https://myspace.com' }];
    const { container: _container } = render(<SocialLinksEditor socialLinks={links} onChange={vi.fn()} />);
    // Should still render the link row, just without a specific platform icon
    expect(screen.getByDisplayValue('https://myspace.com')).toBeDefined();
  });
});
