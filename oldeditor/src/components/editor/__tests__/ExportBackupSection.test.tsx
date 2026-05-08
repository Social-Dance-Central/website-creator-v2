import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('@/lib/websiteExporter', () => ({ exportWebsiteToZip: vi.fn() }));
vi.mock('@/lib/sectionJsonExporter', () => ({ downloadSectionsAsJSON: vi.fn() }));
vi.mock('@/lib/csvSectionExporter', () => ({ downloadSectionsAsCSV: vi.fn() }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('lucide-react', async () => {
  const actual = await vi.importActual('lucide-react');
  return { ...actual, Download: (_p: any) => <span />, Loader2: (_p: any) => <span />, Archive: (_p: any) => <span /> };
});

import { ExportBackupSection } from '../ExportBackupSection';
import { exportWebsiteToZip } from '@/lib/websiteExporter';
import { downloadSectionsAsJSON } from '@/lib/sectionJsonExporter';
import { downloadSectionsAsCSV } from '@/lib/csvSectionExporter';
import { toast } from 'sonner';

const defaultPage = {
  id: 'p1',
  owner_id: 'u1',
  title: 'Test',
  sections: [{ id: 1, type: 'about', label: 'About', show: true, sort_order: 0 }],
} as any;

describe('ExportBackupSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders "Full Website Backup" heading', () => {
    render(<ExportBackupSection page={defaultPage} />);
    expect(screen.getByText('Full Website Backup')).toBeInTheDocument();
  });

  it('renders "Quick Exports" heading', () => {
    render(<ExportBackupSection page={defaultPage} />);
    expect(screen.getByText('Quick Exports')).toBeInTheDocument();
  });

  it('renders "Download Full Backup (ZIP)" button', () => {
    render(<ExportBackupSection page={defaultPage} />);
    expect(screen.getByText('Download Full Backup (ZIP)')).toBeInTheDocument();
  });

  it('renders JSON and CSV export buttons', () => {
    render(<ExportBackupSection page={defaultPage} />);
    expect(screen.getByText('JSON')).toBeInTheDocument();
    expect(screen.getByText('CSV')).toBeInTheDocument();
  });

  it('calls exportWebsiteToZip when full backup button clicked', async () => {
    const user = userEvent.setup();
    vi.mocked(exportWebsiteToZip).mockResolvedValue({ success: true });

    render(<ExportBackupSection page={defaultPage} />);

    const button = screen.getByText('Download Full Backup (ZIP)');
    await user.click(button);

    await waitFor(() => {
      expect(exportWebsiteToZip).toHaveBeenCalledWith(
        expect.objectContaining({ page: defaultPage })
      );
    });
  });

  it('shows error toast when page has no id', async () => {
    const user = userEvent.setup();
    const pageNoId = { ...defaultPage, id: undefined };

    render(<ExportBackupSection page={pageNoId} />);

    const button = screen.getByText('Download Full Backup (ZIP)');
    await user.click(button);

    expect(toast.error).toHaveBeenCalledWith('Page must be saved before exporting');
  });

  it('calls downloadSectionsAsJSON when JSON button clicked', async () => {
    const user = userEvent.setup();

    render(<ExportBackupSection page={defaultPage} />);

    const button = screen.getByText('JSON');
    await user.click(button);

    expect(downloadSectionsAsJSON).toHaveBeenCalledWith(
      defaultPage.sections,
      'Test-sections.json'
    );
  });

  it('shows error toast when no sections to export for JSON', async () => {
    const user = userEvent.setup();
    const pageNoSections = { ...defaultPage, sections: [] };

    render(<ExportBackupSection page={pageNoSections} />);

    const button = screen.getByText('JSON');
    await user.click(button);

    expect(toast.error).toHaveBeenCalledWith('No sections to export');
  });

  // --- New tests for uncovered lines ---

  it('shows error toast when full export fails', async () => {
    const user = userEvent.setup();
    vi.mocked(exportWebsiteToZip).mockResolvedValue({ success: false, error: 'Network timeout' });

    render(<ExportBackupSection page={defaultPage} />);

    const button = screen.getByText('Download Full Backup (ZIP)');
    await user.click(button);

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Network timeout');
    });
  });

  it('shows fallback error message when export fails without error string', async () => {
    const user = userEvent.setup();
    vi.mocked(exportWebsiteToZip).mockResolvedValue({ success: false });

    render(<ExportBackupSection page={defaultPage} />);

    const button = screen.getByText('Download Full Backup (ZIP)');
    await user.click(button);

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Export failed');
    });
  });

  it('calls downloadSectionsAsCSV when CSV button clicked', async () => {
    const user = userEvent.setup();

    render(<ExportBackupSection page={defaultPage} />);

    const button = screen.getByText('CSV');
    await user.click(button);

    expect(downloadSectionsAsCSV).toHaveBeenCalledWith(
      defaultPage.sections,
      'Test-sections.csv'
    );
    expect(toast.success).toHaveBeenCalledWith('Sections CSV downloaded');
  });

  it('shows error toast when no sections to export for CSV', async () => {
    const user = userEvent.setup();
    const pageNoSections = { ...defaultPage, sections: [] };

    render(<ExportBackupSection page={pageNoSections} />);

    const button = screen.getByText('CSV');
    await user.click(button);

    expect(toast.error).toHaveBeenCalledWith('No sections to export');
  });

  it('shows error toast when sections is undefined for CSV export', async () => {
    const user = userEvent.setup();
    const pageUndefinedSections = { ...defaultPage, sections: undefined };

    render(<ExportBackupSection page={pageUndefinedSections} />);

    const button = screen.getByText('CSV');
    await user.click(button);

    expect(toast.error).toHaveBeenCalledWith('No sections to export');
  });

  it('toggles includeMedia checkbox', async () => {
    const user = userEvent.setup();
    vi.mocked(exportWebsiteToZip).mockResolvedValue({ success: true });

    render(<ExportBackupSection page={defaultPage} />);

    // Find the checkbox and uncheck it
    const checkbox = screen.getByRole('checkbox');
    expect(checkbox).toBeChecked();

    await user.click(checkbox);

    // Now export - includeMedia should be false
    const button = screen.getByText('Download Full Backup (ZIP)');
    await user.click(button);

    await waitFor(() => {
      expect(exportWebsiteToZip).toHaveBeenCalledWith(
        expect.objectContaining({ includeMedia: false })
      );
    });
  });

  it('shows success toast when full export succeeds', async () => {
    const user = userEvent.setup();
    vi.mocked(exportWebsiteToZip).mockResolvedValue({ success: true });

    render(<ExportBackupSection page={defaultPage} />);

    const button = screen.getByText('Download Full Backup (ZIP)');
    await user.click(button);

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith('Backup downloaded successfully!');
    });
  });

  it('shows progress text while exporting', async () => {
    let resolveExport: (value: any) => void;
    vi.mocked(exportWebsiteToZip).mockImplementation(({ onProgress }: any) => {
      onProgress?.('Packing files...');
      return new Promise((resolve) => { resolveExport = resolve; });
    });

    const user = userEvent.setup();
    render(<ExportBackupSection page={defaultPage} />);

    const button = screen.getByText('Download Full Backup (ZIP)');
    await user.click(button);

    // While exporting, progress text should be shown
    await waitFor(() => {
      expect(screen.getByText('Packing files...')).toBeInTheDocument();
    });

    // Resolve the export
    resolveExport!({ success: true });

    await waitFor(() => {
      expect(screen.getByText('Download Full Backup (ZIP)')).toBeInTheDocument();
    });
  });
});
