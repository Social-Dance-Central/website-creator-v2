import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

let capturedOnRepoNameChange: ((name: string) => void) | null = null;

vi.mock('../GitHubConfigPanel', () => ({
  GitHubConfigPanel: ({ repoName, onRepoNameChange }: any) => {
    capturedOnRepoNameChange = onRepoNameChange;
    return (
      <div data-testid="github-config">
        <span data-testid="repo-name">{repoName}</span>
        <button onClick={() => onRepoNameChange('new-repo')}>change</button>
      </div>
    );
  },
}));

import { DangerZoneSection } from '../DangerZoneSection';

const defaultPage = {
  id: 'p1',
  owner_id: 'u1',
  title: 'Test',
  sections: [],
  github_repo_name: 'my-repo',
} as any;

describe('DangerZoneSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedOnRepoNameChange = null;
  });

  it('renders advanced settings description text', () => {
    render(<DangerZoneSection page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByText('Advanced settings that affect external services.')).toBeInTheDocument();
  });

  it('renders GitHubConfigPanel with repo name from page', () => {
    render(<DangerZoneSection page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByTestId('github-config')).toBeInTheDocument();
    expect(screen.getByText('my-repo')).toBeInTheDocument();
  });

  it('calls setPage when repo name changes', async () => {
    const user = userEvent.setup();
    const setPage = vi.fn();

    render(<DangerZoneSection page={defaultPage} setPage={setPage} />);

    const changeButton = screen.getByText('change');
    await user.click(changeButton);

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ github_repo_name: 'new-repo' })
    );
  });

  it('sets github_repo_name to undefined when empty string is passed', () => {
    const setPage = vi.fn();
    render(<DangerZoneSection page={defaultPage} setPage={setPage} />);

    // Directly invoke the captured callback with empty string
    capturedOnRepoNameChange!('');

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ github_repo_name: undefined })
    );
  });

  it('passes empty string as repoName when page has no github_repo_name', () => {
    const pageWithoutRepo = { ...defaultPage, github_repo_name: undefined } as any;
    render(<DangerZoneSection page={pageWithoutRepo} setPage={vi.fn()} />);
    expect(screen.getByTestId('repo-name')).toHaveTextContent('');
  });
});
