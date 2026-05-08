import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BackupIndicator } from '../BackupIndicator';

describe('BackupIndicator', () => {
  it('shows "Backing up..." when isBackingUp is true', () => {
    render(
      <BackupIndicator
        isBackingUp={true}
        lastBackupTime={new Date()}
      />
    );
    expect(screen.getByText('Backing up...')).toBeInTheDocument();
  });

  it('shows "No local backup" when lastBackupTime is null and not backing up', () => {
    render(
      <BackupIndicator
        isBackingUp={false}
        lastBackupTime={null}
      />
    );
    expect(screen.getByText('No local backup')).toBeInTheDocument();
  });

  it('shows "Backed up" with time distance when lastBackupTime is set', () => {
    const recentTime = new Date(Date.now() - 60000); // 1 minute ago
    render(
      <BackupIndicator
        isBackingUp={false}
        lastBackupTime={recentTime}
      />
    );
    expect(screen.getByText(/Backed up/)).toBeInTheDocument();
  });

  it('applies custom className', () => {
    const { container } = render(
      <BackupIndicator
        isBackingUp={false}
        lastBackupTime={null}
        className="my-custom-class"
      />
    );
    const wrapper = container.querySelector('.my-custom-class');
    expect(wrapper).toBeInTheDocument();
  });

  it('renders CloudOff icon when no lastBackupTime', () => {
    const { container } = render(
      <BackupIndicator
        isBackingUp={false}
        lastBackupTime={null}
      />
    );
    // The tooltip trigger contains the icons
    expect(container.querySelector('svg')).toBeInTheDocument();
  });

  it('renders Cloud icon with green color when backed up and not backing up', () => {
    const { container } = render(
      <BackupIndicator
        isBackingUp={false}
        lastBackupTime={new Date()}
      />
    );
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    const cls = svg?.getAttribute('class') ?? '';
    expect(cls).toContain('text-green-500');
  });

  it('renders Cloud icon with pulse animation when backing up', () => {
    const { container } = render(
      <BackupIndicator
        isBackingUp={true}
        lastBackupTime={new Date()}
      />
    );
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    const cls = svg?.getAttribute('class') ?? '';
    expect(cls).toContain('animate-pulse');
  });
});
