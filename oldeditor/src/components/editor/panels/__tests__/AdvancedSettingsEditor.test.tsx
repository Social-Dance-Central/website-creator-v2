import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('../../ExportBackupSection', () => ({
  ExportBackupSection: ({ page }: any) => (
    <div data-testid="export-backup-section">Export for {page.id}</div>
  ),
}));

vi.mock('../../DangerZoneSection', () => ({
  DangerZoneSection: ({ page, setPage: _setPage }: any) => (
    <div data-testid="danger-zone-section">Danger for {page.id}</div>
  ),
}));

import { AdvancedSettingsEditor } from '../AdvancedSettingsEditor';

const makePage = (overrides = {}) => ({
  id: 'page-1',
  owner_id: 'user-1',
  title: 'Test Page',
  ...overrides,
});

describe('AdvancedSettingsEditor', () => {
  it('renders Export & Backup heading', () => {
    render(<AdvancedSettingsEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Export & Backup')).toBeDefined();
  });

  it('renders Danger Zone heading', () => {
    render(<AdvancedSettingsEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Danger Zone')).toBeDefined();
  });

  it('renders ExportBackupSection with page prop', () => {
    render(<AdvancedSettingsEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByTestId('export-backup-section')).toBeDefined();
    expect(screen.getByText('Export for page-1')).toBeDefined();
  });

  it('renders DangerZoneSection with page prop', () => {
    render(<AdvancedSettingsEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByTestId('danger-zone-section')).toBeDefined();
    expect(screen.getByText('Danger for page-1')).toBeDefined();
  });

  it('passes different page id correctly', () => {
    render(
      <AdvancedSettingsEditor page={makePage({ id: 'page-42' })} setPage={vi.fn()} />
    );
    expect(screen.getByText('Export for page-42')).toBeDefined();
    expect(screen.getByText('Danger for page-42')).toBeDefined();
  });
});
