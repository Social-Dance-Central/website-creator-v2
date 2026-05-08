import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('@/lib/supabase/externalClient', () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: 'test-token' } } }) } },
}));
vi.mock('lucide-react', async () => {
  const actual = await vi.importActual('lucide-react');
  return { ...actual, Github: (_p: any) => <span data-testid="github-icon" />, Check: (_p: any) => <span data-testid="check-icon" />, X: (_p: any) => <span data-testid="x-icon" />, Loader2: (_p: any) => <span data-testid="loader-icon" /> };
});

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { GitHubConfigPanel } from '../GitHubConfigPanel';

describe('GitHubConfigPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders "GitHub Repository" heading', () => {
    render(<GitHubConfigPanel repoName="" onRepoNameChange={vi.fn()} />);
    expect(screen.getByText('GitHub Repository')).toBeInTheDocument();
  });

  it('renders repo name input', () => {
    render(<GitHubConfigPanel repoName="" onRepoNameChange={vi.fn()} />);
    expect(screen.getByPlaceholderText('my-website')).toBeInTheDocument();
  });

  it('renders description text about publish', () => {
    render(<GitHubConfigPanel repoName="" onRepoNameChange={vi.fn()} />);
    expect(screen.getByText(/Configure the repository where your website will be published/)).toBeInTheDocument();
  });

  it('calls onRepoNameChange on blur', async () => {
    const user = userEvent.setup();
    const onRepoNameChange = vi.fn();

    render(<GitHubConfigPanel repoName="" onRepoNameChange={onRepoNameChange} />);

    const input = screen.getByPlaceholderText('my-website');
    await user.click(input);
    await user.type(input, 'my-repo');
    await user.tab();

    expect(onRepoNameChange).toHaveBeenCalledWith('my-repo');
  });

  it('calls onRepoNameChange on Enter key', async () => {
    const user = userEvent.setup();
    const onRepoNameChange = vi.fn();

    render(<GitHubConfigPanel repoName="" onRepoNameChange={onRepoNameChange} />);

    const input = screen.getByPlaceholderText('my-website');
    await user.click(input);
    await user.type(input, 'my-repo{Enter}');

    expect(onRepoNameChange).toHaveBeenCalledWith('my-repo');
  });

  it('syncs local state when repoName prop changes', () => {
    const { rerender } = render(
      <GitHubConfigPanel repoName="old-repo" onRepoNameChange={vi.fn()} />
    );

    expect(screen.getByDisplayValue('old-repo')).toBeInTheDocument();

    rerender(<GitHubConfigPanel repoName="new-repo" onRepoNameChange={vi.fn()} />);

    expect(screen.getByDisplayValue('new-repo')).toBeInTheDocument();
  });

  it('shows check icon when repo exists', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ exists: true }),
    });

    await act(async () => {
      render(<GitHubConfigPanel repoName="existing-repo" onRepoNameChange={vi.fn()} />);
    });

    // Advance past the 500ms debounce
    await act(async () => {
      vi.advanceTimersByTime(600);
    });

    // Flush pending promises
    await act(async () => {
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getByTestId('check-icon')).toBeInTheDocument();
    });

    vi.useRealTimers();
  });

  it('shows X icon when repo does not exist', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ exists: false }),
    });

    await act(async () => {
      render(<GitHubConfigPanel repoName="missing-repo" onRepoNameChange={vi.fn()} />);
    });

    // Advance past the 500ms debounce
    await act(async () => {
      vi.advanceTimersByTime(600);
    });

    // Flush pending promises
    await act(async () => {
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getByTestId('x-icon')).toBeInTheDocument();
    });

    vi.useRealTimers();
  });

  it('shows X icon when fetch returns non-ok response', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockFetch.mockResolvedValue({
      ok: false,
      statusText: 'Internal Server Error',
    });

    await act(async () => {
      render(<GitHubConfigPanel repoName="error-repo" onRepoNameChange={vi.fn()} />);
    });

    await act(async () => {
      vi.advanceTimersByTime(600);
    });

    await act(async () => {
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getByTestId('x-icon')).toBeInTheDocument();
    });

    vi.useRealTimers();
  });

  it('shows X icon when fetch throws an error', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockFetch.mockRejectedValue(new Error('Network error'));

    await act(async () => {
      render(<GitHubConfigPanel repoName="fail-repo" onRepoNameChange={vi.fn()} />);
    });

    await act(async () => {
      vi.advanceTimersByTime(600);
    });

    await act(async () => {
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getByTestId('x-icon')).toBeInTheDocument();
    });

    vi.useRealTimers();
  });

  it('does not show status icon when repoName is empty', () => {
    render(<GitHubConfigPanel repoName="" onRepoNameChange={vi.fn()} />);
    expect(screen.queryByTestId('check-icon')).not.toBeInTheDocument();
    expect(screen.queryByTestId('x-icon')).not.toBeInTheDocument();
    expect(screen.queryByTestId('loader-icon')).not.toBeInTheDocument();
  });

  it('trims whitespace on blur', async () => {
    const user = userEvent.setup();
    const onRepoNameChange = vi.fn();
    render(<GitHubConfigPanel repoName="" onRepoNameChange={onRepoNameChange} />);

    const input = screen.getByPlaceholderText('my-website');
    await user.click(input);
    await user.type(input, '  my-repo  ');
    await user.tab();

    expect(onRepoNameChange).toHaveBeenCalledWith('my-repo');
  });
});
