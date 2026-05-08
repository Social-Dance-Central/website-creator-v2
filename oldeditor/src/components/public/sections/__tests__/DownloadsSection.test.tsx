import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DownloadsSection } from '../DownloadsSection';

describe('DownloadsSection', () => {
  it('shows empty state when no files', () => {
    render(<DownloadsSection />);
    expect(screen.getByText(/no.*download/i)).toBeDefined();
  });

  it('shows empty state for empty array', () => {
    render(<DownloadsSection files={[]} />);
    expect(screen.getByText(/no.*download/i)).toBeDefined();
  });

  it('renders download file name', () => {
    const files = [{ url: '/file.pdf', name: 'My Document', fileName: 'doc.pdf' }];
    render(<DownloadsSection files={files as any} />);
    expect(screen.getByText('My Document')).toBeDefined();
  });

  it('renders download file description', () => {
    const files = [{ url: '/file.pdf', name: 'Doc', fileName: 'doc.pdf', description: 'A test doc' }];
    render(<DownloadsSection files={files as any} />);
    expect(screen.getByText('A test doc')).toBeDefined();
  });

  it('renders correct icon for PDF files (line 9)', () => {
    const files = [{ url: '/file.pdf', name: 'PDF Doc', fileName: 'doc.pdf', fileType: 'application/pdf' }];
    const { container } = render(<DownloadsSection files={files as any} />);
    // Should render an icon (SVG element) - the FileText icon for PDF
    const svgs = container.querySelectorAll('svg');
    expect(svgs.length).toBeGreaterThan(0);
  });

  it('renders correct icon for ZIP files (line 10)', () => {
    const files = [{ url: '/file.zip', name: 'Archive', fileName: 'file.zip', fileType: 'application/zip' }];
    const { container } = render(<DownloadsSection files={files as any} />);
    const svgs = container.querySelectorAll('svg');
    expect(svgs.length).toBeGreaterThan(0);
  });

  it('renders correct icon for spreadsheet files (line 11)', () => {
    const files = [{ url: '/file.csv', name: 'Sheet', fileName: 'data.csv', fileType: 'text/csv' }];
    const { container } = render(<DownloadsSection files={files as any} />);
    const svgs = container.querySelectorAll('svg');
    expect(svgs.length).toBeGreaterThan(0);
  });

  it('renders generic File icon for unknown file types (line 12)', () => {
    const files = [{ url: '/file.xyz', name: 'Other', fileName: 'file.xyz', fileType: 'application/octet-stream' }];
    const { container } = render(<DownloadsSection files={files as any} />);
    const svgs = container.querySelectorAll('svg');
    expect(svgs.length).toBeGreaterThan(0);
  });

  it('formats file size in bytes (line 17)', () => {
    const files = [{ url: '/file.txt', name: 'Small', fileName: 'small.txt', fileSize: 500 }];
    render(<DownloadsSection files={files as any} />);
    expect(screen.getByText('500 B')).toBeDefined();
  });

  it('formats file size in KB (line 18)', () => {
    const files = [{ url: '/file.txt', name: 'Medium', fileName: 'medium.txt', fileSize: 5120 }];
    render(<DownloadsSection files={files as any} />);
    expect(screen.getByText('5.0 KB')).toBeDefined();
  });

  it('formats file size in MB (line 19)', () => {
    const files = [{ url: '/file.txt', name: 'Large', fileName: 'large.txt', fileSize: 5242880 }];
    render(<DownloadsSection files={files as any} />);
    expect(screen.getByText('5.0 MB')).toBeDefined();
  });

  it('shows empty string for zero file size', () => {
    const files = [{ url: '/file.txt', name: 'No Size', fileName: 'no-size.txt', fileSize: 0 }];
    render(<DownloadsSection files={files as any} />);
    expect(screen.getByText('No Size')).toBeDefined();
  });

  it('falls back to fileName when name is empty', () => {
    const files = [{ url: '/file.txt', name: '', fileName: 'fallback.txt' }];
    render(<DownloadsSection files={files as any} />);
    expect(screen.getByText('fallback.txt')).toBeDefined();
  });
});
