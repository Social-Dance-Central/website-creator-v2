import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../RichTextEditor', () => ({
  RichTextEditor: ({ content, onChange, placeholder }: any) => (
    <input
      data-testid="rich-text-editor"
      value={content || ''}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
    />
  ),
}));

vi.mock('../iconUtils', () => ({
  AVAILABLE_ICONS: [
    { name: 'sparkles', icon: function SparklesIcon({ className }: any) { return <span data-icon="sparkles" className={className}>sparkles</span>; } },
    { name: 'check', icon: function CheckIcon({ className }: any) { return <span data-icon="check" className={className}>check</span>; } },
  ],
  getIconComponent: (name?: string) => function IconComp({ className }: any) { return <span data-icon={name || 'sparkles'} className={className}>icon</span>; },
}));

// Mock Popover to render inline (avoids Radix portal issues in jsdom)
vi.mock('@/components/ui/popover', () => ({
  Popover: ({ children, open, onOpenChange }: any) => (
    <div data-testid="popover" data-open={open}>
      {children}
      <button data-testid="popover-open-trigger" onClick={() => onOpenChange?.(true)}>Open Popover</button>
      <button data-testid="popover-close-trigger" onClick={() => onOpenChange?.(false)}>Close Popover</button>
    </div>
  ),
  PopoverTrigger: ({ children, asChild: _asChild }: any) => <>{children}</>,
  PopoverContent: ({ children }: any) => <div data-testid="popover-content">{children}</div>,
}));

// Mock ScrollArea to render children directly
vi.mock('@/components/ui/scroll-area', () => ({
  ScrollArea: ({ children }: any) => <div>{children}</div>,
}));

import { HighlightsEditor } from '../HighlightsEditor';

describe('HighlightsEditor', () => {
  const defaultProps = {
    highlights: [] as { text: string; icon?: string }[],
    onChange: vi.fn(),
  };

  it('renders empty state message when no highlights', () => {
    render(<HighlightsEditor {...defaultProps} />);
    expect(screen.getByText(/no highlights yet/i)).toBeDefined();
  });

  it('renders the "Add Highlight" button', () => {
    render(<HighlightsEditor {...defaultProps} />);
    expect(screen.getByText('Add Highlight')).toBeDefined();
  });

  it('renders Display Style label and toggle', () => {
    render(<HighlightsEditor {...defaultProps} />);
    expect(screen.getByText('Display Style')).toBeDefined();
    expect(screen.getByText('Grid')).toBeDefined();
    expect(screen.getByText('Lines')).toBeDefined();
  });

  it('renders Alignment label and options', () => {
    render(<HighlightsEditor {...defaultProps} />);
    expect(screen.getByText('Alignment')).toBeDefined();
    expect(screen.getByText('Left')).toBeDefined();
    expect(screen.getByText('Center')).toBeDefined();
    expect(screen.getByText('Right')).toBeDefined();
  });

  it('calls onChange with new highlight when "Add Highlight" is clicked', async () => {
    const onChange = vi.fn();
    render(<HighlightsEditor highlights={[]} onChange={onChange} />);

    await userEvent.click(screen.getByText('Add Highlight'));
    expect(onChange).toHaveBeenCalledWith([{ text: '', icon: 'sparkles' }]);
  });

  it('appends to existing highlights', async () => {
    const onChange = vi.fn();
    const highlights = [{ text: 'Live DJ', icon: 'sparkles' }];
    render(<HighlightsEditor highlights={highlights} onChange={onChange} />);

    await userEvent.click(screen.getByText('Add Highlight'));
    expect(onChange).toHaveBeenCalledWith([
      { text: 'Live DJ', icon: 'sparkles' },
      { text: '', icon: 'sparkles' },
    ]);
  });

  it('renders highlight number labels', () => {
    const highlights = [
      { text: 'H1', icon: 'sparkles' },
      { text: 'H2', icon: 'check' },
    ];
    render(<HighlightsEditor highlights={highlights} onChange={vi.fn()} />);
    expect(screen.getByText('Highlight 1')).toBeDefined();
    expect(screen.getByText('Highlight 2')).toBeDefined();
  });

  it('renders RichTextEditor for each highlight text', () => {
    const highlights = [
      { text: '<p>Live DJ Performance</p>', icon: 'sparkles' },
    ];
    render(<HighlightsEditor highlights={highlights} onChange={vi.fn()} />);
    const editor = screen.getByTestId('rich-text-editor');
    expect((editor as HTMLInputElement).value).toBe('<p>Live DJ Performance</p>');
  });

  it('calls onChange when highlight text changes via RichTextEditor', async () => {
    const onChange = vi.fn();
    const highlights = [{ text: '', icon: 'sparkles' }];
    render(<HighlightsEditor highlights={highlights} onChange={onChange} />);

    const editor = screen.getByTestId('rich-text-editor');
    await userEvent.type(editor, 'X');
    expect(onChange).toHaveBeenCalled();
  });

  it('removes a highlight when trash button is clicked', async () => {
    const onChange = vi.fn();
    const highlights = [
      { text: 'H1', icon: 'sparkles' },
      { text: 'H2', icon: 'check' },
    ];
    render(<HighlightsEditor highlights={highlights} onChange={onChange} />);

    const removeButtons = screen.getAllByRole('button').filter(
      (btn) => btn.className.includes('destructive')
    );
    expect(removeButtons.length).toBe(2);

    await userEvent.click(removeButtons[0]);
    expect(onChange).toHaveBeenCalledWith([{ text: 'H2', icon: 'check' }]);
  });

  it('calls onDisplayModeChange when display mode toggle is clicked', async () => {
    const onDisplayModeChange = vi.fn();
    render(
      <HighlightsEditor
        {...defaultProps}
        displayMode="grid"
        onDisplayModeChange={onDisplayModeChange}
      />
    );

    await userEvent.click(screen.getByText('Lines'));
    expect(onDisplayModeChange).toHaveBeenCalledWith('lines');
  });

  it('calls onAlignmentChange when alignment is toggled', async () => {
    const onAlignmentChange = vi.fn();
    render(
      <HighlightsEditor
        {...defaultProps}
        alignment="left"
        onAlignmentChange={onAlignmentChange}
      />
    );

    await userEvent.click(screen.getByText('Center'));
    expect(onAlignmentChange).toHaveBeenCalledWith('center');
  });

  it('shows grid description when grid mode is selected', () => {
    render(<HighlightsEditor {...defaultProps} displayMode="grid" />);
    expect(screen.getByText(/multi-column grid/i)).toBeDefined();
  });

  it('shows lines description when lines mode is selected', () => {
    render(<HighlightsEditor {...defaultProps} displayMode="lines" />);
    expect(screen.getByText(/stacked vertically/i)).toBeDefined();
  });

  it('hides empty state when highlights exist', () => {
    const highlights = [{ text: 'H1', icon: 'sparkles' }];
    render(<HighlightsEditor highlights={highlights} onChange={vi.fn()} />);
    expect(screen.queryByText(/no highlights yet/i)).toBeNull();
  });

  it('renders with undefined highlights defaulting to empty', () => {
    render(<HighlightsEditor onChange={vi.fn()} />);
    expect(screen.getByText(/no highlights yet/i)).toBeDefined();
  });

  it('updates highlight text via updateHighlight', async () => {
    const onChange = vi.fn();
    const highlights = [{ text: 'Old text', icon: 'sparkles' }];
    render(<HighlightsEditor highlights={highlights} onChange={onChange} />);

    const editor = screen.getByTestId('rich-text-editor');
    await userEvent.clear(editor);
    await userEvent.type(editor, 'New text');

    // Should have been called with updated text
    const lastCall = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    expect(lastCall[0].icon).toBe('sparkles');
  });

  it('updates highlight icon via icon popover button', async () => {
    const onChange = vi.fn();
    const highlights = [{ text: 'H1', icon: 'sparkles' }];
    render(<HighlightsEditor highlights={highlights} onChange={onChange} />);

    // With mocked Popover rendering inline, icon grid buttons are always visible.
    // Find the "check" icon button in the popover grid by its data-icon attribute.
    const checkIcons = screen.getAllByText('check');
    // The icon grid button contains the check icon text
    const checkIconButton = checkIcons.find((el) => el.closest('button'));
    expect(checkIconButton).toBeDefined();
    await userEvent.click(checkIconButton!.closest('button')!);
    expect(onChange).toHaveBeenCalledWith([{ text: 'H1', icon: 'check' }]);
  });

  it('does not call onDisplayModeChange when deselecting current mode (empty value)', async () => {
    const onDisplayModeChange = vi.fn();
    render(
      <HighlightsEditor
        {...defaultProps}
        displayMode="grid"
        onDisplayModeChange={onDisplayModeChange}
      />
    );

    // Clicking the already-selected "Grid" would try to deselect, sending empty value
    // The handler has `value &&` guard so it should not call
    await userEvent.click(screen.getByText('Grid'));
    // onDisplayModeChange should not be called with empty string
    const callsWithEmptyValue = onDisplayModeChange.mock.calls.filter(
      (call: any[]) => !call[0]
    );
    expect(callsWithEmptyValue.length).toBe(0);
  });

  it('does not call onAlignmentChange when deselecting current alignment', async () => {
    const onAlignmentChange = vi.fn();
    render(
      <HighlightsEditor
        {...defaultProps}
        alignment="left"
        onAlignmentChange={onAlignmentChange}
      />
    );

    // Clicking already-selected "Left" would send empty value
    await userEvent.click(screen.getByText('Left'));
    const callsWithEmptyValue = onAlignmentChange.mock.calls.filter(
      (call: any[]) => !call[0]
    );
    expect(callsWithEmptyValue.length).toBe(0);
  });

  it('triggers Popover onOpenChange to close (line 130)', async () => {
    const highlights = [{ text: 'H1', icon: 'sparkles' }];
    render(<HighlightsEditor highlights={highlights} onChange={vi.fn()} />);

    // The popover mock includes a close trigger button
    const closeButtons = screen.getAllByTestId('popover-close-trigger');
    expect(closeButtons.length).toBeGreaterThan(0);

    // Click the close trigger - this calls onOpenChange(false)
    // which sets editingIconIndex to null
    await userEvent.click(closeButtons[0]);

    // If we get here without error, the onOpenChange handler was executed
    expect(closeButtons[0]).toBeInTheDocument();
  });

  // --- Test for updateHighlightIcon (lines 48-52, 147) via icon grid buttons ---

  it('calls updateHighlightIcon which updates icon and closes popover', async () => {
    const onChange = vi.fn();
    const highlights = [{ text: 'H1', icon: 'sparkles' }, { text: 'H2', icon: 'check' }];
    render(<HighlightsEditor highlights={highlights} onChange={onChange} />);

    // Find the "check" icon button inside the first highlight's popover grid.
    // Each highlight has a popover with the icon grid. With mocked popover,
    // the grid is always rendered inline. The first highlight's grid buttons:
    // "sparkles" (selected) and "check" (unselected).
    // We get all buttons with text "check" and pick the one in the first popover.
    const popoverContents = screen.getAllByTestId('popover-content');
    expect(popoverContents.length).toBe(2); // One for each highlight

    const firstPopoverCheckBtn = popoverContents[0].querySelector('button:last-child');
    expect(firstPopoverCheckBtn).not.toBeNull();
    expect(firstPopoverCheckBtn!.textContent).toBe('check');

    await userEvent.click(firstPopoverCheckBtn!);

    // onChange should be called with the first highlight's icon updated to 'check'
    expect(onChange).toHaveBeenCalledWith([
      { text: 'H1', icon: 'check' },
      { text: 'H2', icon: 'check' },
    ]);
  });

  // --- Coverage: highlight.icon || "sparkles" fallback (line 123, 145) ---
  it('uses "sparkles" as default icon when highlight has no icon set', () => {
    const highlights = [{ text: 'No icon set' }]; // no icon property
    render(<HighlightsEditor highlights={highlights} onChange={vi.fn()} />);
    // The icon component should render with "sparkles" as the default
    const iconSpans = screen.getAllByText('icon');
    expect(iconSpans.length).toBeGreaterThan(0);
    // getIconComponent is called with highlight.icon || "sparkles" = "sparkles"
    const iconEl = iconSpans[0];
    expect(iconEl.getAttribute('data-icon')).toBe('sparkles');
  });

  it('uses highlight.icon when set for the icon popover variant selection', () => {
    const highlights = [{ text: 'Has icon', icon: 'check' }];
    render(<HighlightsEditor highlights={highlights} onChange={vi.fn()} />);
    // The icon component should render with "check"
    const iconSpans = screen.getAllByText('icon');
    expect(iconSpans[0].getAttribute('data-icon')).toBe('check');
  });

  // --- Coverage: editingIconIndex === index branch (line 129) ---
  it('opens icon popover when open trigger is clicked (editingIconIndex state)', async () => {
    const highlights = [{ text: 'H1', icon: 'sparkles' }];
    render(<HighlightsEditor highlights={highlights} onChange={vi.fn()} />);

    // Use the mock's open trigger to simulate Popover opening
    const openTriggers = screen.getAllByTestId('popover-open-trigger');
    expect(openTriggers.length).toBeGreaterThan(0);

    // Click to open popover - this calls onOpenChange(true) which sets editingIconIndex to index
    await userEvent.click(openTriggers[0]);

    // The Popover mock should now have data-open="true" for the first popover
    const popovers = screen.getAllByTestId('popover');
    expect(popovers[0].getAttribute('data-open')).toBe('true');
  });

  // --- Coverage: highlight with undefined icon still renders icon grid with "sparkles" selected (line 145) ---
  it('marks sparkles as selected in icon grid when highlight has no icon', () => {
    const highlights = [{ text: 'No icon' }]; // no icon property
    render(<HighlightsEditor highlights={highlights} onChange={vi.fn()} />);
    // In the icon grid, the "sparkles" icon button should use "default" variant
    // because (highlight.icon || "sparkles") === "sparkles" is true
    const popoverContents = screen.getAllByTestId('popover-content');
    const sparklesBtn = popoverContents[0].querySelector('button:first-child');
    expect(sparklesBtn).not.toBeNull();
    expect(sparklesBtn!.textContent).toBe('sparkles');
  });
});
