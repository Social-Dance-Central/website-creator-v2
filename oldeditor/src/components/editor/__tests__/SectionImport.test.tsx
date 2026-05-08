import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ children, open }: any) => open ? <div data-testid="dialog">{children}</div> : null,
  DialogContent: ({ children }: any) => <div>{children}</div>,
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <h2>{children}</h2>,
  DialogDescription: ({ children }: any) => <p>{children}</p>,
  DialogFooter: ({ children }: any) => <div>{children}</div>,
}));

vi.mock('@/components/ui/scroll-area', () => ({
  ScrollArea: ({ children }: any) => <div>{children}</div>,
}));

vi.mock('@/components/ui/collapsible', () => ({
  Collapsible: ({ children }: any) => <div>{children}</div>,
  CollapsibleContent: ({ children }: any) => <div>{children}</div>,
  CollapsibleTrigger: ({ children, asChild: _asChild }: any) => <div>{children}</div>,
}));

vi.mock('@/lib/csv', () => ({
  parseCSVFile: vi.fn(),
  VALID_TYPES: ['about', 'gallery', 'form', 'pricing', 'highlights'],
}));

vi.mock('@/lib/sectionJsonParser', () => ({
  parseJSONFile: vi.fn(),
}));

vi.mock('@/hooks/public/use-toast', () => ({
  toast: vi.fn(),
}));

// Mock lucide-react icons
vi.mock('lucide-react', async () => {
  const actual = await vi.importActual('lucide-react');
  const mockIcon = (name: string) => (props: any) => <span data-testid={`icon-${name}`} {...props} />;
  return {
    ...actual,
    Upload: mockIcon('upload'),
    Download: mockIcon('download'),
    FileText: mockIcon('file-text'),
    AlertCircle: mockIcon('alert-circle'),
    CheckCircle2: mockIcon('check-circle'),
    XCircle: mockIcon('x-circle'),
    AlertTriangle: mockIcon('alert-triangle'),
    SkipForward: mockIcon('skip-forward'),
    Lightbulb: mockIcon('lightbulb'),
    FileJson: mockIcon('file-json'),
    FileSpreadsheet: mockIcon('file-spreadsheet'),
  };
});

import { SectionImport } from '../SectionImport';
import { parseCSVFile } from '@/lib/csv';
import { parseJSONFile } from '@/lib/sectionJsonParser';
import { toast } from '@/hooks/public/use-toast';

const defaultProps = {
  open: true,
  onOpenChange: vi.fn(),
  onImport: vi.fn(),
  existingSectionCount: 0,
  format: 'csv' as const,
};

describe('SectionImport', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders nothing when not open', () => {
    const { container } = render(
      <SectionImport {...defaultProps} open={false} />
    );
    expect(container.innerHTML).toBe('');
  });

  it('renders dialog when open with CSV format', () => {
    render(<SectionImport {...defaultProps} format="csv" />);
    expect(screen.getByTestId('dialog')).toBeInTheDocument();
    expect(screen.getByText('Import Sections from CSV')).toBeInTheDocument();
  });

  it('renders dialog when open with JSON format', () => {
    render(<SectionImport {...defaultProps} format="json" />);
    expect(screen.getByTestId('dialog')).toBeInTheDocument();
    expect(screen.getByText('Restore from JSON Backup')).toBeInTheDocument();
  });

  it('shows "Download CSV Template" button for CSV format', () => {
    render(<SectionImport {...defaultProps} format="csv" />);
    expect(screen.getByText('Download CSV Template')).toBeInTheDocument();
  });

  it('does not show template button for JSON format', () => {
    render(<SectionImport {...defaultProps} format="json" />);
    expect(screen.queryByText('Download CSV Template')).not.toBeInTheDocument();
  });

  it('shows JSON format info when JSON and no results', () => {
    render(<SectionImport {...defaultProps} format="json" />);
    expect(
      screen.getByText(/JSON backups preserve all section data/)
    ).toBeInTheDocument();
  });

  it('renders drop zone with correct file type', () => {
    render(<SectionImport {...defaultProps} format="csv" />);
    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    expect(fileInput).toBeInTheDocument();
    expect(fileInput.accept).toBe('.csv');
  });

  it('calls onImport when import button clicked with sections', async () => {
    const onImport = vi.fn();
    const mockSections = [
      { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card' },
    ];

    vi.mocked(parseCSVFile).mockResolvedValue({
      sections: mockSections as any,
      errors: [],
      warnings: [],
      totalRows: 1,
      skippedRows: 0,
      successfulRows: 1,
    });

    render(
      <SectionImport {...defaultProps} onImport={onImport} />
    );

    // Simulate file upload via the hidden input
    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['type,label\nabout,About'], 'test.csv', { type: 'text/csv' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    // Wait for parsing
    await waitFor(() => {
      expect(screen.getByText(/section.*ready to import/i)).toBeInTheDocument();
    });

    // Click the import button
    const importButton = screen.getByRole('button', { name: /Import/i });
    await userEvent.click(importButton);

    expect(onImport).toHaveBeenCalled();
  });

  it('disables import button when no sections', () => {
    render(<SectionImport {...defaultProps} />);
    // The Import/Restore button should be disabled when there are no sections
    const buttons = screen.getAllByRole('button');
    const importButton = buttons.find(
      (btn) => btn.textContent?.includes('Import') || btn.textContent?.includes('Restore')
    );
    expect(importButton).toBeDisabled();
  });

  it('shows CSV parse results with success count', async () => {
    vi.mocked(parseCSVFile).mockResolvedValue({
      sections: [
        { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card' },
        { id: 2, type: 'gallery', label: 'Gallery', show: true, sort_order: 1, layout: 'card' },
      ] as any,
      errors: [],
      warnings: [],
      totalRows: 2,
      skippedRows: 0,
      successfulRows: 2,
    });

    render(<SectionImport {...defaultProps} format="csv" />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['data'], 'test.csv', { type: 'text/csv' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText('2 rows parsed successfully')).toBeInTheDocument();
    });
  });

  it('shows CSV errors when present', async () => {
    vi.mocked(parseCSVFile).mockResolvedValue({
      sections: [],
      errors: [
        {
          rowNumber: 2,
          rowData: { type: 'invalid', label: 'Test' },
          errorType: 'invalid_type' as const,
          message: 'Invalid section type "invalid"',
          suggestion: 'Did you mean "info"?',
        },
      ],
      warnings: [],
      totalRows: 1,
      skippedRows: 0,
      successfulRows: 0,
    });

    render(<SectionImport {...defaultProps} format="csv" />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['data'], 'test.csv', { type: 'text/csv' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText('1 rows failed')).toBeInTheDocument();
      expect(screen.getByText('Invalid section type "invalid"')).toBeInTheDocument();
    });
  });

  it('shows JSON validation errors', async () => {
    vi.mocked(parseJSONFile).mockResolvedValue({
      sections: [],
      errors: ['Section 1: Missing or invalid \'type\' field'],
      importVersion: null,
      exportDate: null,
    });

    render(<SectionImport {...defaultProps} format="json" />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['{}'], 'test.json', { type: 'application/json' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText('Validation Errors')).toBeInTheDocument();
      expect(screen.getByText("Section 1: Missing or invalid 'type' field")).toBeInTheDocument();
    });
  });

  it('shows section preview list', async () => {
    vi.mocked(parseCSVFile).mockResolvedValue({
      sections: [
        { id: 1, type: 'about', label: 'About Us', show: true, sort_order: 0, layout: 'card' },
        { id: 2, type: 'gallery', label: 'Photo Gallery', show: true, sort_order: 1, layout: 'full-width' },
      ] as any,
      errors: [],
      warnings: [],
      totalRows: 2,
      skippedRows: 0,
      successfulRows: 2,
    });

    render(<SectionImport {...defaultProps} format="csv" />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['data'], 'test.csv', { type: 'text/csv' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText('About Us')).toBeInTheDocument();
      expect(screen.getByText('Photo Gallery')).toBeInTheDocument();
      expect(screen.getByText('about')).toBeInTheDocument();
      expect(screen.getByText('gallery')).toBeInTheDocument();
    });
  });

  it('calls onOpenChange(false) when Cancel clicked', async () => {
    const onOpenChange = vi.fn();
    render(<SectionImport {...defaultProps} onOpenChange={onOpenChange} />);

    const cancelButton = screen.getByRole('button', { name: /Cancel/i });
    await userEvent.click(cancelButton);

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('renders drop zone with .json accept for JSON format', () => {
    render(<SectionImport {...defaultProps} format="json" />);
    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    expect(fileInput).toBeInTheDocument();
    expect(fileInput.accept).toBe('.json');
  });

  it('shows toast for wrong file extension (CSV expected, JSON uploaded)', async () => {
    const { toast } = await import('@/hooks/public/use-toast');
    render(<SectionImport {...defaultProps} format="csv" />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['{}'], 'test.json', { type: 'application/json' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({
        title: 'Invalid file type',
        variant: 'destructive',
      }));
    });
  });

  it('shows toast for wrong file extension (JSON expected, CSV uploaded)', async () => {
    const { toast } = await import('@/hooks/public/use-toast');
    render(<SectionImport {...defaultProps} format="json" />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['data'], 'test.csv', { type: 'text/csv' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({
        title: 'Invalid file type',
        variant: 'destructive',
      }));
    });
  });

  it('handles JSON import with sections successfully', async () => {
    const mockSections = [
      { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: { text: 'Hello' } },
    ];

    vi.mocked(parseJSONFile).mockResolvedValue({
      sections: mockSections as any,
      errors: [],
      importVersion: '1.0',
      exportDate: '2026-01-15T00:00:00.000Z',
    });

    render(<SectionImport {...defaultProps} format="json" />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['[]'], 'backup.json', { type: 'application/json' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText('Import Summary')).toBeInTheDocument();
      expect(screen.getByText(/1 sections found/)).toBeInTheDocument();
      expect(screen.getByText(/Export v1.0/)).toBeInTheDocument();
    });
  });

  it('shows JSON import date when exportDate is present', async () => {
    vi.mocked(parseJSONFile).mockResolvedValue({
      sections: [{ id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: {} }] as any,
      errors: [],
      importVersion: '1.0',
      exportDate: '2026-01-15T00:00:00.000Z',
    });

    render(<SectionImport {...defaultProps} format="json" />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['[]'], 'backup.json', { type: 'application/json' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText(/Exported:/)).toBeInTheDocument();
    });
  });

  it('handles drag over event by setting drag state', () => {
    render(<SectionImport {...defaultProps} format="csv" />);

    // Find the drop zone (the div that wraps the file input)
    const dropZone = screen.getByText(/Drop .CSV file here/).closest('div')!;

    fireEvent.dragOver(dropZone, { preventDefault: vi.fn() });
    // After dragOver, the drop zone should have primary border styling
    expect(dropZone.className).toContain('border-primary');
  });

  it('handles drag leave event by resetting drag state', () => {
    render(<SectionImport {...defaultProps} format="csv" />);

    const dropZone = screen.getByText(/Drop .CSV file here/).closest('div')!;

    // First drag over
    fireEvent.dragOver(dropZone, { preventDefault: vi.fn() });
    expect(dropZone.className).toContain('border-primary');

    // Then drag leave
    fireEvent.dragLeave(dropZone, { preventDefault: vi.fn() });
    expect(dropZone.className).not.toContain('border-primary bg-primary');
  });

  it('handles file drop with valid CSV file', async () => {
    const mockSections = [
      { id: 1, type: 'about', label: 'Dropped Section', show: true, sort_order: 0, layout: 'card' },
    ];

    vi.mocked(parseCSVFile).mockResolvedValue({
      sections: mockSections as any,
      errors: [],
      warnings: [],
      totalRows: 1,
      skippedRows: 0,
      successfulRows: 1,
    });

    render(<SectionImport {...defaultProps} format="csv" />);

    const dropZone = screen.getByText(/Drop .CSV file here/).closest('div')!;

    const file = new File(['type,label\nabout,Dropped Section'], 'dropped.csv', { type: 'text/csv' });
    const dataTransfer = { files: [file], preventDefault: vi.fn() };

    fireEvent.drop(dropZone, { dataTransfer, preventDefault: vi.fn() });

    await waitFor(() => {
      expect(parseCSVFile).toHaveBeenCalled();
    });
  });

  it('shows CSV warnings when present', async () => {
    vi.mocked(parseCSVFile).mockResolvedValue({
      sections: [
        { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card' },
      ] as any,
      errors: [],
      warnings: [
        { rowNumber: 2, message: 'Content is unusually short', field: 'content' },
      ],
      totalRows: 1,
      skippedRows: 0,
      successfulRows: 1,
    });

    render(<SectionImport {...defaultProps} format="csv" />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['data'], 'test.csv', { type: 'text/csv' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText('Content Warnings')).toBeInTheDocument();
      expect(screen.getByText(/Content is unusually short/)).toBeInTheDocument();
    });
  });

  it('shows skipped rows count when present', async () => {
    vi.mocked(parseCSVFile).mockResolvedValue({
      sections: [
        { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card' },
      ] as any,
      errors: [],
      warnings: [],
      totalRows: 5,
      skippedRows: 3,
      successfulRows: 1,
    });

    render(<SectionImport {...defaultProps} format="csv" />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['data'], 'test.csv', { type: 'text/csv' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText('3 empty rows skipped')).toBeInTheDocument();
    });
  });

  it('shows valid types reference when CSV has invalid_type errors', async () => {
    vi.mocked(parseCSVFile).mockResolvedValue({
      sections: [],
      errors: [
        {
          rowNumber: 2,
          rowData: { type: 'badtype', label: 'Test' },
          errorType: 'invalid_type' as const,
          message: 'Invalid type "badtype"',
          suggestion: null,
        },
      ],
      warnings: [],
      totalRows: 1,
      skippedRows: 0,
      successfulRows: 0,
    });

    render(<SectionImport {...defaultProps} format="csv" />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['data'], 'test.csv', { type: 'text/csv' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText('Valid section types:')).toBeInTheDocument();
      expect(screen.getByText('about')).toBeInTheDocument();
      expect(screen.getByText('gallery')).toBeInTheDocument();
    });
  });

  it('displays file name after selecting a file', async () => {
    vi.mocked(parseCSVFile).mockResolvedValue({
      sections: [],
      errors: [],
      warnings: [],
      totalRows: 0,
      skippedRows: 0,
      successfulRows: 0,
    });

    render(<SectionImport {...defaultProps} format="csv" />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['data'], 'my-sections.csv', { type: 'text/csv' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText('my-sections.csv')).toBeInTheDocument();
    });
  });

  it('shows Restore button text for JSON format', () => {
    render(<SectionImport {...defaultProps} format="json" />);
    const buttons = screen.getAllByRole('button');
    const restoreButton = buttons.find(btn => btn.textContent?.includes('Restore'));
    expect(restoreButton).toBeInTheDocument();
  });

  it('confirms JSON import and calls onImport', async () => {
    const onImport = vi.fn();
    const mockSections = [
      { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card', content: { text: 'test' } },
      { id: 2, type: 'gallery', label: 'Gallery', show: true, sort_order: 1, layout: 'card', content: {} },
    ];

    vi.mocked(parseJSONFile).mockResolvedValue({
      sections: mockSections as any,
      errors: [],
      importVersion: '1.0',
      exportDate: null,
    });

    render(<SectionImport {...defaultProps} format="json" onImport={onImport} />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['[]'], 'backup.json', { type: 'application/json' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText(/2 sections ready to import/)).toBeInTheDocument();
    });

    // Click Restore button
    const restoreButton = screen.getByRole('button', { name: /Restore/i });
    await userEvent.click(restoreButton);

    expect(onImport).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({ type: 'about' }),
      expect.objectContaining({ type: 'gallery' }),
    ]));
  });

  // --- New tests for uncovered lines ---

  it('shows error toast when JSON parsing throws an error', async () => {
    vi.mocked(parseJSONFile).mockRejectedValue(new Error('Malformed JSON'));

    render(<SectionImport {...defaultProps} format="json" />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['not valid json'], 'bad.json', { type: 'application/json' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({
        title: 'Failed to parse JSON',
        description: 'Malformed JSON',
        variant: 'destructive',
      }));
    });
  });

  it('shows error toast when CSV parsing throws an error', async () => {
    vi.mocked(parseCSVFile).mockRejectedValue(new Error('CSV parse failure'));

    render(<SectionImport {...defaultProps} format="csv" />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['bad,csv'], 'bad.csv', { type: 'text/csv' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({
        title: 'Failed to parse CSV',
        description: 'CSV parse failure',
        variant: 'destructive',
      }));
    });
  });

  it('shows error toast with "Unknown error" when parsing throws a non-Error', async () => {
    vi.mocked(parseJSONFile).mockRejectedValue('string error');

    render(<SectionImport {...defaultProps} format="json" />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['{}'], 'bad.json', { type: 'application/json' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({
        title: 'Failed to parse JSON',
        description: 'Unknown error',
        variant: 'destructive',
      }));
    });
  });

  it('downloads CSV template when clicking Download CSV Template button', () => {
    // Mock URL.createObjectURL and URL.revokeObjectURL
    const mockUrl = 'blob:mock-url';
    const createObjectURLSpy = vi.fn().mockReturnValue(mockUrl);
    const revokeObjectURLSpy = vi.fn();
    global.URL.createObjectURL = createObjectURLSpy;
    global.URL.revokeObjectURL = revokeObjectURLSpy;

    // Render first, before mocking createElement
    render(<SectionImport {...defaultProps} format="csv" />);

    // Now mock document.createElement only for the "a" element used by downloadTemplate
    const mockLink = { href: '', download: '', click: vi.fn() };
    const originalCreateElement = document.createElement.bind(document);
    const createElementSpy = vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'a') return mockLink as any;
      return originalCreateElement(tag);
    });

    const templateButton = screen.getByText('Download CSV Template');
    fireEvent.click(templateButton);

    expect(createObjectURLSpy).toHaveBeenCalled();
    expect(mockLink.download).toBe('sections-template.csv');
    expect(mockLink.click).toHaveBeenCalled();
    expect(revokeObjectURLSpy).toHaveBeenCalledWith(mockUrl);

    createElementSpy.mockRestore();
  });

  it('shows missing_field error icon and label for CSV errors', async () => {
    vi.mocked(parseCSVFile).mockResolvedValue({
      sections: [],
      errors: [
        {
          rowNumber: 2,
          rowData: { type: '', label: '' },
          errorType: 'missing_field' as const,
          message: 'Missing required field "type"',
          suggestion: null,
        },
      ],
      warnings: [],
      totalRows: 1,
      skippedRows: 0,
      successfulRows: 0,
    });

    render(<SectionImport {...defaultProps} format="csv" />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['data'], 'test.csv', { type: 'text/csv' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText('Missing Field')).toBeInTheDocument();
      // The XCircle icon is used for missing_field
      expect(screen.getAllByTestId('icon-x-circle').length).toBeGreaterThan(0);
    });
  });

  it('shows invalid_layout error label for CSV errors', async () => {
    vi.mocked(parseCSVFile).mockResolvedValue({
      sections: [],
      errors: [
        {
          rowNumber: 2,
          rowData: { type: 'about', label: 'About' },
          errorType: 'invalid_layout' as const,
          message: 'Invalid layout "wide"',
          suggestion: 'Did you mean "full-width"?',
        },
      ],
      warnings: [],
      totalRows: 1,
      skippedRows: 0,
      successfulRows: 0,
    });

    render(<SectionImport {...defaultProps} format="csv" />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['data'], 'test.csv', { type: 'text/csv' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText('Invalid Layout')).toBeInTheDocument();
    });
  });

  it('shows default error label for unknown CSV error types', async () => {
    vi.mocked(parseCSVFile).mockResolvedValue({
      sections: [],
      errors: [
        {
          rowNumber: 2,
          rowData: { type: 'about', label: 'About' },
          errorType: 'content_warning' as any,
          message: 'Some content issue',
          suggestion: null,
        },
      ],
      warnings: [],
      totalRows: 1,
      skippedRows: 0,
      successfulRows: 0,
    });

    render(<SectionImport {...defaultProps} format="csv" />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['data'], 'test.csv', { type: 'text/csv' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      // The default case of getErrorLabel returns 'Error'
      expect(screen.getByText('Error')).toBeInTheDocument();
    });
  });

  it('triggers file input click when drop zone is clicked', () => {
    render(<SectionImport {...defaultProps} format="csv" />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const clickSpy = vi.spyOn(fileInput, 'click');

    // Click the drop zone area
    const dropZone = screen.getByText(/Drop .CSV file here/).closest('div')!;
    fireEvent.click(dropZone);

    expect(clickSpy).toHaveBeenCalled();
    clickSpy.mockRestore();
  });

  it('shows warning indicators on section preview rows with warnings', async () => {
    vi.mocked(parseCSVFile).mockResolvedValue({
      sections: [
        { id: 1, type: 'about', label: 'About', show: true, sort_order: 0, layout: 'card' },
        { id: 2, type: 'gallery', label: 'Gallery', show: true, sort_order: 1, layout: 'card' },
      ] as any,
      errors: [],
      warnings: [
        { rowNumber: 2, message: 'Content is short', field: 'content' },
      ],
      totalRows: 2,
      skippedRows: 0,
      successfulRows: 2,
    });

    render(<SectionImport {...defaultProps} format="csv" />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['data'], 'test.csv', { type: 'text/csv' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      // Row 2 (index 0, rowNumber=2) should show warning count
      expect(screen.getByText('1 warning')).toBeInTheDocument();
      // The warnings summary should show "1 rows have warnings"
      expect(screen.getByText('1 rows have warnings')).toBeInTheDocument();
    });
  });

  it('shows error row data type and label in detailed error card', async () => {
    vi.mocked(parseCSVFile).mockResolvedValue({
      sections: [],
      errors: [
        {
          rowNumber: 3,
          rowData: { type: 'badtype', label: 'My Section' },
          errorType: 'invalid_type' as const,
          message: 'Invalid type',
          suggestion: 'Did you mean "about"?',
        },
      ],
      warnings: [],
      totalRows: 1,
      skippedRows: 0,
      successfulRows: 0,
    });

    render(<SectionImport {...defaultProps} format="csv" />);

    const fileInput = document.getElementById('section-file-input') as HTMLInputElement;
    const file = new File(['data'], 'test.csv', { type: 'text/csv' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      // Check rowData.type and rowData.label are rendered
      expect(screen.getByText(/"badtype"/)).toBeInTheDocument();
      expect(screen.getByText(/"My Section"/)).toBeInTheDocument();
      // Check suggestion is rendered
      expect(screen.getByText('Did you mean "about"?')).toBeInTheDocument();
    });
  });
});
