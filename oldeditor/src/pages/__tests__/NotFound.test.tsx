import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import NotFound from '../NotFound';

describe('NotFound', () => {
  it('renders 404 heading', () => {
    render(
      <MemoryRouter>
        <NotFound />
      </MemoryRouter>
    );
    expect(screen.getByText('404')).toBeDefined();
  });

  it('renders error message', () => {
    render(
      <MemoryRouter>
        <NotFound />
      </MemoryRouter>
    );
    expect(screen.getByText(/wrong turn on the dance floor/i)).toBeDefined();
  });

  it('renders home link', () => {
    render(
      <MemoryRouter>
        <NotFound />
      </MemoryRouter>
    );
    const links = screen.getAllByRole('link');
    const homeLink = links.find(l => l.getAttribute('href') === '/');
    expect(homeLink).toBeDefined();
  });

  it('logs 404 error to console', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <MemoryRouter initialEntries={['/nonexistent']}>
        <NotFound />
      </MemoryRouter>
    );
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining('404'),
      expect.any(String)
    );
    consoleSpy.mockRestore();
  });

  it('renders SDC symbol image', () => {
    render(
      <MemoryRouter>
        <NotFound />
      </MemoryRouter>
    );
    const img = screen.getByRole('img');
    expect(img).toBeDefined();
  });
});
