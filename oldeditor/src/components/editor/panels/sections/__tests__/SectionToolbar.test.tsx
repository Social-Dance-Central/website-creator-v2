import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Mock exporters
vi.mock('@/lib/csvSectionExporter', () => ({ downloadSectionsAsCSV: vi.fn() }));
vi.mock('@/lib/sectionJsonExporter', () => ({ downloadSectionsAsJSON: vi.fn() }));

// Mock lucide-react icons as spans
vi.mock('lucide-react', () => ({
  Plus: (props: any) => <span data-testid="icon-plus" {...props} />,
  Download: (props: any) => <span data-testid="icon-download" {...props} />,
  Upload: (props: any) => <span data-testid="icon-upload" {...props} />,
  FileJson: (props: any) => <span data-testid="icon-file-json" {...props} />,
  FileSpreadsheet: (props: any) => <span data-testid="icon-file-spreadsheet" {...props} />,
  ChevronDown: (props: any) => <span data-testid="icon-chevron-down" {...props} />,
  Filter: (props: any) => <span data-testid="icon-filter" {...props} />,
  ChevronsUpDown: (props: any) => <span data-testid="icon-chevrons-up-down" {...props} />,
  ChevronsDownUp: (props: any) => <span data-testid="icon-chevrons-down-up" {...props} />,
}));

// Mock Select component for jsdom compatibility
vi.mock('@/components/ui/select', () => ({
  Select: ({ children, value, onValueChange }: any) => <select value={value} onChange={(e: any) => onValueChange?.(e.target.value)}>{children}</select>,
  SelectTrigger: ({ children }: any) => <>{children}</>,
  SelectContent: ({ children }: any) => <>{children}</>,
  SelectItem: ({ children, value }: any) => <option value={value}>{children}</option>,
  SelectValue: ({ placeholder }: any) => <span>{placeholder}</span>,
}));

import { SectionToolbar } from '../SectionToolbar';
import type { ImportFormat } from '../../../SectionImport';

const defaultProps = {
  sections: [
    { id: 1, type: 'about', label: 'About', show: true, sort_order: 0 },
    { id: 2, type: 'gallery', label: 'Gallery', show: true, sort_order: 1 },
    { id: 3, type: 'form', label: 'Contact', show: true, sort_order: 2 },
  ] as any[],
  filteredCount: 3,
  onAddSection: vi.fn(),
  onOpenImport: vi.fn() as ReturnType<typeof vi.fn<(format: ImportFormat) => void>>,
  pageFilter: 'all',
  onPageFilterChange: vi.fn(),
  pageOptions: [{ id: 1, slug: 'about', label: 'About' }],
  allExpanded: false,
  onToggleExpandAll: vi.fn(),
};

describe('SectionToolbar', () => {
  it('renders "Sections" heading', () => {
    render(<SectionToolbar {...defaultProps} />);
    expect(screen.getByText('Sections')).toBeInTheDocument();
  });

  it('renders "Add Section" button', () => {
    render(<SectionToolbar {...defaultProps} />);
    expect(screen.getByText('Add Section')).toBeInTheDocument();
  });

  it('calls onAddSection when Add Section is clicked', async () => {
    const onAddSection = vi.fn();
    render(<SectionToolbar {...defaultProps} onAddSection={onAddSection} />);
    await userEvent.click(screen.getByText('Add Section'));
    expect(onAddSection).toHaveBeenCalledTimes(1);
  });

  it('renders section count for all sections ("3 sections")', () => {
    render(<SectionToolbar {...defaultProps} />);
    expect(screen.getByText('3 sections')).toBeInTheDocument();
  });

  it('renders filtered count ("2 of 3")', () => {
    render(<SectionToolbar {...defaultProps} filteredCount={2} />);
    expect(screen.getByText('2 of 3')).toBeInTheDocument();
  });

  it('renders page filter with All Pages option', () => {
    render(<SectionToolbar {...defaultProps} />);
    expect(screen.getByText('All Pages')).toBeInTheDocument();
  });

  it('renders Expand/Collapse button', () => {
    render(<SectionToolbar {...defaultProps} />);
    const expandButton = screen.getByTitle('Expand all sections');
    expect(expandButton).toBeInTheDocument();
  });

  it('disables expand button when filteredCount is 0', () => {
    render(<SectionToolbar {...defaultProps} filteredCount={0} sections={[]} />);
    const expandButton = screen.getByTitle('Expand all sections');
    expect(expandButton).toBeDisabled();
  });

  it('calls onToggleExpandAll when expand button is clicked', async () => {
    const onToggleExpandAll = vi.fn();
    render(<SectionToolbar {...defaultProps} onToggleExpandAll={onToggleExpandAll} />);
    await userEvent.click(screen.getByTitle('Expand all sections'));
    expect(onToggleExpandAll).toHaveBeenCalledTimes(1);
  });

  it('renders Export button', () => {
    render(<SectionToolbar {...defaultProps} />);
    expect(screen.getByText('Export')).toBeInTheDocument();
  });

  it('renders Import button', () => {
    render(<SectionToolbar {...defaultProps} />);
    expect(screen.getByText('Import')).toBeInTheDocument();
  });

  it('renders drag hint text', () => {
    render(<SectionToolbar {...defaultProps} />);
    expect(screen.getByText(/Drag to reorder/)).toBeInTheDocument();
  });

  it('calls onPageFilterChange when page filter select changes', async () => {
    const onPageFilterChange = vi.fn();
    render(<SectionToolbar {...defaultProps} onPageFilterChange={onPageFilterChange} />);
    const select = screen.getByRole('combobox');
    await userEvent.selectOptions(select, 'main');
    expect(onPageFilterChange).toHaveBeenCalledWith('main');
  });

  it('shows collapse title when allExpanded is true', () => {
    render(<SectionToolbar {...defaultProps} allExpanded={true} />);
    const collapseButton = screen.getByTitle('Collapse all sections');
    expect(collapseButton).toBeInTheDocument();
  });

  it('shows ChevronsDownUp icon when allExpanded is true', () => {
    render(<SectionToolbar {...defaultProps} allExpanded={true} />);
    expect(screen.getByTestId('icon-chevrons-down-up')).toBeInTheDocument();
  });

  it('shows ChevronsUpDown icon when allExpanded is false', () => {
    render(<SectionToolbar {...defaultProps} allExpanded={false} />);
    expect(screen.getByTestId('icon-chevrons-up-down')).toBeInTheDocument();
  });

  it('disables Export button when sections are empty', () => {
    render(<SectionToolbar {...defaultProps} sections={[]} filteredCount={0} />);
    const exportBtn = screen.getByText('Export').closest('button');
    expect(exportBtn).toBeDisabled();
  });

  // --- Tests for export/import dropdown menu item clicks ---

  it('calls downloadSectionsAsJSON when Full Backup (JSON) export is clicked', async () => {
    const { downloadSectionsAsJSON } = await import('@/lib/sectionJsonExporter');
    render(<SectionToolbar {...defaultProps} />);
    await userEvent.click(screen.getByText('Export'));
    await userEvent.click(screen.getByText('Full Backup (JSON)'));
    expect(downloadSectionsAsJSON).toHaveBeenCalledWith(defaultProps.sections);
  });

  it('calls downloadSectionsAsCSV when Spreadsheet (CSV) export is clicked', async () => {
    const { downloadSectionsAsCSV } = await import('@/lib/csvSectionExporter');
    render(<SectionToolbar {...defaultProps} />);
    await userEvent.click(screen.getByText('Export'));
    await userEvent.click(screen.getByText('Spreadsheet (CSV)'));
    expect(downloadSectionsAsCSV).toHaveBeenCalledWith(defaultProps.sections);
  });

  it('calls onOpenImport with "json" when From JSON Backup is clicked', async () => {
    const onOpenImport = vi.fn();
    render(<SectionToolbar {...defaultProps} onOpenImport={onOpenImport} />);
    await userEvent.click(screen.getByText('Import'));
    await userEvent.click(screen.getByText('From JSON Backup'));
    expect(onOpenImport).toHaveBeenCalledWith('json');
  });

  it('calls onOpenImport with "csv" when From CSV is clicked', async () => {
    const onOpenImport = vi.fn();
    render(<SectionToolbar {...defaultProps} onOpenImport={onOpenImport} />);
    await userEvent.click(screen.getByText('Import'));
    await userEvent.click(screen.getByText('From CSV'));
    expect(onOpenImport).toHaveBeenCalledWith('csv');
  });
});
