import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SEOChecklist } from '../SEOChecklist';

describe('SEOChecklist', () => {
  it('renders all checklist items', () => {
    const items = [
      { label: 'Title is set', status: 'pass' as const },
      { label: 'Description is set', status: 'fail' as const },
      { label: 'Keyword density', status: 'warning' as const },
    ];
    render(<SEOChecklist items={items} />);
    expect(screen.getByText('Title is set')).toBeInTheDocument();
    expect(screen.getByText('Description is set')).toBeInTheDocument();
    expect(screen.getByText('Keyword density')).toBeInTheDocument();
  });

  it('renders green icon for pass status', () => {
    const items = [{ label: 'Passing item', status: 'pass' as const }];
    const { container } = render(<SEOChecklist items={items} />);
    const icon = container.querySelector('.text-green-500');
    expect(icon).toBeInTheDocument();
  });

  it('renders red icon for fail status', () => {
    const items = [{ label: 'Failing item', status: 'fail' as const }];
    const { container } = render(<SEOChecklist items={items} />);
    const icon = container.querySelector('.text-red-500');
    expect(icon).toBeInTheDocument();
  });

  it('renders yellow icon for warning status', () => {
    const items = [{ label: 'Warning item', status: 'warning' as const }];
    const { container } = render(<SEOChecklist items={items} />);
    const icon = container.querySelector('.text-yellow-500');
    expect(icon).toBeInTheDocument();
  });

  it('shows hint for fail items', () => {
    const items = [
      { label: 'Missing description', status: 'fail' as const, hint: 'Add a meta description' },
    ];
    render(<SEOChecklist items={items} />);
    expect(screen.getByText('Add a meta description')).toBeInTheDocument();
  });

  it('shows hint for warning items', () => {
    const items = [
      { label: 'Short title', status: 'warning' as const, hint: 'Title could be longer' },
    ];
    render(<SEOChecklist items={items} />);
    expect(screen.getByText('Title could be longer')).toBeInTheDocument();
  });

  it('does NOT show hint for pass items even when hint is provided', () => {
    const items = [
      { label: 'Good title', status: 'pass' as const, hint: 'This hint should be hidden' },
    ];
    render(<SEOChecklist items={items} />);
    expect(screen.queryByText('This hint should be hidden')).not.toBeInTheDocument();
  });

  it('renders empty list when no items', () => {
    const { container } = render(<SEOChecklist items={[]} />);
    const wrapper = container.firstElementChild;
    expect(wrapper?.children.length).toBe(0);
  });

  it('applies text-foreground class to pass labels', () => {
    const items = [{ label: 'Pass label', status: 'pass' as const }];
    render(<SEOChecklist items={items} />);
    const label = screen.getByText('Pass label');
    expect(label.className).toContain('text-foreground');
  });

  it('applies text-muted-foreground class to fail labels', () => {
    const items = [{ label: 'Fail label', status: 'fail' as const }];
    render(<SEOChecklist items={items} />);
    const label = screen.getByText('Fail label');
    expect(label.className).toContain('text-muted-foreground');
  });

  it('applies text-muted-foreground class to warning labels', () => {
    const items = [{ label: 'Warning label', status: 'warning' as const }];
    render(<SEOChecklist items={items} />);
    const label = screen.getByText('Warning label');
    expect(label.className).toContain('text-muted-foreground');
  });

  it('renders multiple items with mixed statuses', () => {
    const items = [
      { label: 'Item A', status: 'pass' as const },
      { label: 'Item B', status: 'fail' as const, hint: 'Fix this' },
      { label: 'Item C', status: 'warning' as const, hint: 'Check this' },
      { label: 'Item D', status: 'pass' as const },
    ];
    const { container } = render(<SEOChecklist items={items} />);
    expect(container.querySelectorAll('.text-green-500').length).toBe(2);
    expect(container.querySelectorAll('.text-red-500').length).toBe(1);
    expect(container.querySelectorAll('.text-yellow-500').length).toBe(1);
    expect(screen.getByText('Fix this')).toBeInTheDocument();
    expect(screen.getByText('Check this')).toBeInTheDocument();
  });
});
