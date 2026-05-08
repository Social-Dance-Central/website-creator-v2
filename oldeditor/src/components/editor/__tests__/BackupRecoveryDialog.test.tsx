import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BackupRecoveryDialog } from '../BackupRecoveryDialog';
import type { BackupEntry } from '@/lib/autoBackupStorage';

const mockBackup: BackupEntry = {
  id: 'backup-1',
  pageId: 'page-1',
  timestamp: new Date(Date.now() - 300000).toISOString(), // 5 minutes ago
  sectionCount: 3,
  sections: [],
};

describe('BackupRecoveryDialog', () => {
  it('renders nothing when backup is null', () => {
    const { container } = render(
      <BackupRecoveryDialog
        open={true}
        backup={null}
        onRestore={vi.fn()}
        onDiscard={vi.fn()}
      />
    );
    expect(container.innerHTML).toBe('');
  });

  it('renders dialog content when backup is provided and open', () => {
    render(
      <BackupRecoveryDialog
        open={true}
        backup={mockBackup}
        onRestore={vi.fn()}
        onDiscard={vi.fn()}
      />
    );
    expect(screen.getByText('Unsaved Work Found')).toBeInTheDocument();
    expect(screen.getByText(/local backup was found/)).toBeInTheDocument();
  });

  it('shows section count from backup', () => {
    render(
      <BackupRecoveryDialog
        open={true}
        backup={mockBackup}
        onRestore={vi.fn()}
        onDiscard={vi.fn()}
      />
    );
    expect(screen.getByText('3 sections')).toBeInTheDocument();
  });

  it('shows singular "section" for sectionCount of 1', () => {
    const singleSectionBackup = { ...mockBackup, sectionCount: 1 };
    render(
      <BackupRecoveryDialog
        open={true}
        backup={singleSectionBackup}
        onRestore={vi.fn()}
        onDiscard={vi.fn()}
      />
    );
    expect(screen.getByText('1 section')).toBeInTheDocument();
  });

  it('calls onRestore when Restore Backup button is clicked', async () => {
    const onRestore = vi.fn();
    render(
      <BackupRecoveryDialog
        open={true}
        backup={mockBackup}
        onRestore={onRestore}
        onDiscard={vi.fn()}
      />
    );

    await userEvent.click(screen.getByText('Restore Backup'));
    expect(onRestore).toHaveBeenCalledTimes(1);
  });

  it('calls onDiscard when Discard Backup button is clicked', async () => {
    const onDiscard = vi.fn();
    render(
      <BackupRecoveryDialog
        open={true}
        backup={mockBackup}
        onRestore={vi.fn()}
        onDiscard={onDiscard}
      />
    );

    await userEvent.click(screen.getByText('Discard Backup'));
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });

  it('shows time ago text', () => {
    render(
      <BackupRecoveryDialog
        open={true}
        backup={mockBackup}
        onRestore={vi.fn()}
        onDiscard={vi.fn()}
      />
    );
    // formatDistanceToNow will show something like "5 minutes ago"
    expect(screen.getByText(/minutes ago|about/i)).toBeInTheDocument();
  });
});
