import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('@/components/ui/popover', async () => {
  const React = await import('react');
  return {
    Popover: ({ open, onOpenChange, children }: any) => {
      // Use internal state for uncontrolled, or follow controlled `open` prop
      const controlled = open !== undefined;
      const [internalOpen, setInternalOpen] = React.useState(false);
      const isOpen = controlled ? open : internalOpen;
      const toggle = () => {
        const next = !isOpen;
        if (!controlled) setInternalOpen(next);
        onOpenChange?.(next);
      };
      return React.createElement('div', { 'data-popover-open': String(isOpen) },
        React.Children.map(children, (child: any) => {
          if (!child || !React.isValidElement(child)) return child;
          return React.cloneElement(child as React.ReactElement<any>, { __isOpen: isOpen, __toggle: toggle });
        })
      );
    },
    PopoverTrigger: React.forwardRef(({ children, asChild, __isOpen, __toggle, ...rest }: any, ref: any) => {
      if (asChild && React.isValidElement(children)) {
        return React.cloneElement(children as React.ReactElement<any>, {
          ref,
          onClick: (...args: any[]) => {
            (children as any).props?.onClick?.(...args);
            __toggle?.();
          },
        });
      }
      return React.createElement('button', { ref, onClick: __toggle, ...rest }, children);
    }),
    PopoverContent: React.forwardRef(({ children, __isOpen, __toggle, ...rest }: any, ref: any) => {
      if (!__isOpen) return null;
      return React.createElement('div', { ref, ...rest }, children);
    }),
  };
});

vi.mock('../iconUtils', () => ({
  AVAILABLE_ICONS: [
    { name: 'sparkles', icon: function SparklesIcon({ className }: any) { return <span className={className} data-icon="sparkles">sparkles</span>; } },
    { name: 'check', icon: function CheckIcon({ className }: any) { return <span className={className} data-icon="check">check</span>; } },
  ],
  getIconComponent: () => function IconComp({ className }: any) { return <span className={className} data-icon="selected">icon</span>; },
}));

import { AttributesEditor } from '../AttributesEditor';

describe('AttributesEditor', () => {
  const defaultProps = {
    attributes: [] as any[],
    onChange: vi.fn(),
  };

  it('renders "Feature Attributes" label', () => {
    render(<AttributesEditor {...defaultProps} />);
    expect(screen.getByText('Feature Attributes')).toBeDefined();
  });

  it('renders alignment toggle with left/center/right', () => {
    render(<AttributesEditor {...defaultProps} />);
    expect(screen.getByText('Alignment')).toBeDefined();
    expect(screen.getByLabelText('Align left')).toBeDefined();
    expect(screen.getByLabelText('Align center')).toBeDefined();
    expect(screen.getByLabelText('Align right')).toBeDefined();
  });

  it('renders attribute input placeholder', () => {
    render(<AttributesEditor {...defaultProps} />);
    expect(screen.getByPlaceholderText('e.g., Wheelchair Accessible')).toBeDefined();
  });

  it('renders URL input placeholder', () => {
    render(<AttributesEditor {...defaultProps} />);
    expect(screen.getByPlaceholderText('Link URL (optional)')).toBeDefined();
  });

  it('adds attribute on Enter key press', async () => {
    const onChange = vi.fn();
    render(<AttributesEditor attributes={[]} onChange={onChange} />);

    const input = screen.getByPlaceholderText('e.g., Wheelchair Accessible');
    await userEvent.type(input, 'Free Parking{Enter}');

    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ label: 'Free Parking', icon: 'check' }),
    ]);
  });

  it('prevents adding duplicate attributes', async () => {
    const onChange = vi.fn();
    const attributes = [{ label: 'WiFi', icon: 'check' }];
    render(<AttributesEditor attributes={attributes} onChange={onChange} />);

    const input = screen.getByPlaceholderText('e.g., Wheelchair Accessible');
    await userEvent.type(input, 'WiFi{Enter}');

    expect(onChange).not.toHaveBeenCalled();
  });

  it('prevents adding empty/whitespace attributes', async () => {
    const onChange = vi.fn();
    render(<AttributesEditor attributes={[]} onChange={onChange} />);

    const input = screen.getByPlaceholderText('e.g., Wheelchair Accessible');
    await userEvent.type(input, '   {Enter}');

    expect(onChange).not.toHaveBeenCalled();
  });

  it('normalizes URL by adding https:// prefix', async () => {
    const onChange = vi.fn();
    render(<AttributesEditor attributes={[]} onChange={onChange} />);

    const labelInput = screen.getByPlaceholderText('e.g., Wheelchair Accessible');
    const urlInput = screen.getByPlaceholderText('Link URL (optional)');

    await userEvent.type(urlInput, 'example.com');
    await userEvent.type(labelInput, 'Website{Enter}');

    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({
        label: 'Website',
        url: 'https://example.com',
      }),
    ]);
  });

  it('keeps URLs that already have https://', async () => {
    const onChange = vi.fn();
    render(<AttributesEditor attributes={[]} onChange={onChange} />);

    const labelInput = screen.getByPlaceholderText('e.g., Wheelchair Accessible');
    const urlInput = screen.getByPlaceholderText('Link URL (optional)');

    await userEvent.type(urlInput, 'https://example.com');
    await userEvent.type(labelInput, 'Website{Enter}');

    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({
        label: 'Website',
        url: 'https://example.com',
      }),
    ]);
  });

  it('renders existing attributes as badges', () => {
    const attributes = [
      { label: 'WiFi', icon: 'check' },
      { label: 'Parking', icon: 'check' },
    ];
    render(<AttributesEditor attributes={attributes} onChange={vi.fn()} />);
    expect(screen.getByText('WiFi')).toBeDefined();
    expect(screen.getByText('Parking')).toBeDefined();
  });

  it('normalizes string attributes to object format', () => {
    const attributes = ['WiFi', 'Parking'] as any[];
    render(<AttributesEditor attributes={attributes} onChange={vi.fn()} />);
    expect(screen.getByText('WiFi')).toBeDefined();
    expect(screen.getByText('Parking')).toBeDefined();
  });

  it('removes an attribute when X button is clicked', async () => {
    const onChange = vi.fn();
    const attributes = [
      { label: 'WiFi', icon: 'check' },
      { label: 'Parking', icon: 'check' },
    ];
    render(<AttributesEditor attributes={attributes} onChange={onChange} />);

    // Find the remove (X) buttons with hover:text-destructive class
    const removeButtons = screen.getAllByRole('button').filter(
      (btn) => btn.className.includes('hover:text-destructive')
    );
    expect(removeButtons.length).toBe(2);

    await userEvent.click(removeButtons[0]);
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ label: 'Parking', icon: 'check' }),
    ]);
  });

  it('clears input after adding an attribute', async () => {
    const onChange = vi.fn();
    render(<AttributesEditor attributes={[]} onChange={onChange} />);

    const input = screen.getByPlaceholderText('e.g., Wheelchair Accessible');
    await userEvent.type(input, 'WiFi{Enter}');

    expect((input as HTMLInputElement).value).toBe('');
  });

  it('calls onAlignmentChange when alignment is toggled', async () => {
    const onAlignmentChange = vi.fn();
    render(
      <AttributesEditor
        {...defaultProps}
        alignment="left"
        onAlignmentChange={onAlignmentChange}
      />
    );

    await userEvent.click(screen.getByLabelText('Align center'));
    expect(onAlignmentChange).toHaveBeenCalledWith('center');
  });

  it('adds attribute without URL when URL field is empty', async () => {
    const onChange = vi.fn();
    render(<AttributesEditor attributes={[]} onChange={onChange} />);

    const input = screen.getByPlaceholderText('e.g., Wheelchair Accessible');
    await userEvent.type(input, 'Pet Friendly{Enter}');

    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({
        label: 'Pet Friendly',
        url: undefined,
      }),
    ]);
  });

  it('adds attribute when Plus button is clicked', async () => {
    const onChange = vi.fn();
    render(<AttributesEditor attributes={[]} onChange={onChange} />);

    const input = screen.getByPlaceholderText('e.g., Wheelchair Accessible');
    await userEvent.type(input, 'Dance Floor');

    // Find the Plus button (it's the button right after the input in the flex row)
    const addRow = input.closest('.flex.gap-2');
    const plusButton = addRow?.querySelectorAll('button');
    // The last button in the input row is the Plus button
    const addBtn = plusButton?.[plusButton.length - 1];
    if (addBtn) {
      await userEvent.click(addBtn);
    }

    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ label: 'Dance Floor', icon: 'check' }),
    ]);
  });

  it('calls onAlignmentChange with "right" when right toggle is clicked', async () => {
    const onAlignmentChange = vi.fn();
    render(
      <AttributesEditor
        attributes={[]}
        onChange={vi.fn()}
        alignment="left"
        onAlignmentChange={onAlignmentChange}
      />
    );

    await userEvent.click(screen.getByLabelText('Align right'));
    expect(onAlignmentChange).toHaveBeenCalledWith('right');
  });

  it('preserves existing attributes when adding a new one', async () => {
    const onChange = vi.fn();
    const existing = [
      { label: 'WiFi', icon: 'wifi' },
      { label: 'Parking', icon: 'parking' },
    ];
    render(<AttributesEditor attributes={existing} onChange={onChange} />);

    const input = screen.getByPlaceholderText('e.g., Wheelchair Accessible');
    await userEvent.type(input, 'Air Conditioning{Enter}');

    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ label: 'WiFi' }),
      expect.objectContaining({ label: 'Parking' }),
      expect.objectContaining({ label: 'Air Conditioning' }),
    ]);
  });

  it('removes the last remaining attribute resulting in empty array', async () => {
    const onChange = vi.fn();
    const attributes = [{ label: 'WiFi', icon: 'check' }];
    render(<AttributesEditor attributes={attributes} onChange={onChange} />);

    const removeButtons = screen.getAllByRole('button').filter(
      (btn) => btn.className.includes('hover:text-destructive')
    );
    expect(removeButtons).toHaveLength(1);

    await userEvent.click(removeButtons[0]);
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('keeps URLs with http:// prefix as-is', async () => {
    const onChange = vi.fn();
    render(<AttributesEditor attributes={[]} onChange={onChange} />);

    const labelInput = screen.getByPlaceholderText('e.g., Wheelchair Accessible');
    const urlInput = screen.getByPlaceholderText('Link URL (optional)');

    await userEvent.type(urlInput, 'http://example.com');
    await userEvent.type(labelInput, 'Website{Enter}');

    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({
        label: 'Website',
        url: 'http://example.com',
      }),
    ]);
  });

  it('clears URL input after adding an attribute', async () => {
    const onChange = vi.fn();
    render(<AttributesEditor attributes={[]} onChange={onChange} />);

    const labelInput = screen.getByPlaceholderText('e.g., Wheelchair Accessible');
    const urlInput = screen.getByPlaceholderText('Link URL (optional)');

    await userEvent.type(urlInput, 'example.com');
    await userEvent.type(labelInput, 'Link{Enter}');

    expect((urlInput as HTMLInputElement).value).toBe('');
  });

  it('renders attributes with URL having accent-colored link icon', () => {
    const attributes = [
      { label: 'Website', icon: 'check', url: 'https://example.com' },
    ];
    render(<AttributesEditor attributes={attributes} onChange={vi.fn()} />);

    // Find the ExternalLink button for the attribute with a URL
    // It should have 'text-accent' class when URL is present
    const linkButtons = screen.getAllByRole('button').filter(
      (btn) => btn.getAttribute('title') === 'https://example.com'
    );
    expect(linkButtons).toHaveLength(1);
    expect(linkButtons[0].className).toContain('text-accent');
  });

  it('renders attributes without URL having muted link icon', () => {
    const attributes = [
      { label: 'WiFi', icon: 'check' },
    ];
    render(<AttributesEditor attributes={attributes} onChange={vi.fn()} />);

    // The ExternalLink button should have 'text-muted-foreground' when no URL
    const linkButtons = screen.getAllByRole('button').filter(
      (btn) => btn.getAttribute('title') === 'Add link'
    );
    expect(linkButtons).toHaveLength(1);
    expect(linkButtons[0].className).toContain('text-muted-foreground');
  });

  it('does not render badges section when attributes list is empty', () => {
    render(<AttributesEditor attributes={[]} onChange={vi.fn()} />);

    // No badges should be present - check that no remove buttons exist
    const removeButtons = screen.getAllByRole('button').filter(
      (btn) => btn.className.includes('hover:text-destructive')
    );
    expect(removeButtons).toHaveLength(0);
  });

  it('does not call onAlignmentChange when prop is not provided', async () => {
    // Render without onAlignmentChange
    render(<AttributesEditor attributes={[]} onChange={vi.fn()} alignment="left" />);

    // Clicking should not throw
    await userEvent.click(screen.getByLabelText('Align center'));
    // No assertion needed - just verifying no error is thrown
  });

  // --- Coverage: updateAttributeUrl via onBlur (lines 53-56, 207) ---
  it('updates attribute URL on blur of URL input in badge popover', async () => {
    const onChange = vi.fn();
    const attributes = [
      { label: 'WiFi', icon: 'check', url: 'https://example.com' },
    ];
    render(<AttributesEditor attributes={attributes} onChange={onChange} />);

    // Find the ExternalLink button that opens the URL editing popover
    const linkButtons = screen.getAllByRole('button').filter(
      (btn) => btn.getAttribute('title') === 'https://example.com'
    );
    expect(linkButtons).toHaveLength(1);
    await userEvent.click(linkButtons[0]);

    // The popover should now be open with a URL input
    const urlInput = screen.getByPlaceholderText('https://example.com');
    await userEvent.clear(urlInput);
    await userEvent.type(urlInput, 'https://newurl.com');
    // Trigger blur
    fireEvent.blur(urlInput);

    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ label: 'WiFi', url: 'https://newurl.com' }),
    ]);
  });

  // --- Coverage: updateAttributeUrl normalizes URLs without protocol (lines 54) ---
  it('normalizes URL without protocol when updating via blur', async () => {
    const onChange = vi.fn();
    const attributes = [
      { label: 'WiFi', icon: 'check' },
    ];
    render(<AttributesEditor attributes={attributes} onChange={onChange} />);

    // Open URL editing popover
    const linkButtons = screen.getAllByRole('button').filter(
      (btn) => btn.getAttribute('title') === 'Add link'
    );
    await userEvent.click(linkButtons[0]);

    const urlInput = screen.getByPlaceholderText('https://example.com');
    await userEvent.type(urlInput, 'newsite.com');
    fireEvent.blur(urlInput);

    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ label: 'WiFi', url: 'https://newsite.com' }),
    ]);
  });

  // --- Coverage: updateAttributeUrl with Enter key (lines 209-211) ---
  it('updates attribute URL on Enter key in URL input and closes popover', async () => {
    const onChange = vi.fn();
    const attributes = [
      { label: 'WiFi', icon: 'check', url: 'https://example.com' },
    ];
    render(<AttributesEditor attributes={attributes} onChange={onChange} />);

    const linkButtons = screen.getAllByRole('button').filter(
      (btn) => btn.getAttribute('title') === 'https://example.com'
    );
    await userEvent.click(linkButtons[0]);

    const urlInput = screen.getByPlaceholderText('https://example.com');
    await userEvent.clear(urlInput);
    await userEvent.type(urlInput, 'https://updated.com{Enter}');

    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ label: 'WiFi', url: 'https://updated.com' }),
    ]);
  });

  // --- Coverage: updateAttributeUrl clears URL when input is empty (line 55) ---
  it('clears attribute URL when the input is emptied on blur', async () => {
    const onChange = vi.fn();
    const attributes = [
      { label: 'WiFi', icon: 'check', url: 'https://example.com' },
    ];
    render(<AttributesEditor attributes={attributes} onChange={onChange} />);

    const linkButtons = screen.getAllByRole('button').filter(
      (btn) => btn.getAttribute('title') === 'https://example.com'
    );
    await userEvent.click(linkButtons[0]);

    const urlInput = screen.getByPlaceholderText('https://example.com');
    await userEvent.clear(urlInput);
    fireEvent.blur(urlInput);

    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ label: 'WiFi', url: undefined }),
    ]);
  });

  // --- Coverage: updateAttributeIcon (lines 64-67, 177) ---
  it('updates icon for an existing attribute via icon picker popover', async () => {
    const onChange = vi.fn();
    const attributes = [
      { label: 'WiFi', icon: 'check' },
    ];
    render(<AttributesEditor attributes={attributes} onChange={onChange} />);

    // The icon in the badge is a <button> with className "hover:text-primary transition-colors"
    const iconButtons = screen.getAllByRole('button').filter(
      (btn) => btn.className.includes('hover:text-primary')
    );
    expect(iconButtons.length).toBeGreaterThan(0);
    await userEvent.click(iconButtons[0]);

    // After clicking, the popover opens. Find the sparkles button by text content.
    const sparklesButton = screen.getAllByRole('button').find(btn =>
      btn.textContent?.trim() === 'sparkles'
    );
    expect(sparklesButton).toBeDefined();
    await userEvent.click(sparklesButton!);

    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ label: 'WiFi', icon: 'sparkles' }),
    ]);
  });

  // --- Coverage: icon picker in add-attribute area (lines 122-123) ---
  it('selects icon from popover when adding new attribute', async () => {
    render(<AttributesEditor attributes={[]} onChange={vi.fn()} />);

    // The icon picker trigger in the add area contains "icon" text from the mock getIconComponent
    const iconTriggerButton = screen.getAllByRole('button').find(
      btn => btn.textContent?.trim() === 'icon'
    );
    expect(iconTriggerButton).toBeDefined();
    await userEvent.click(iconTriggerButton!);

    // After clicking, the popover should show available icons
    const sparklesButton = screen.getAllByRole('button').find(btn =>
      btn.textContent?.trim() === 'sparkles'
    );
    expect(sparklesButton).toBeDefined();
    await userEvent.click(sparklesButton!);
    // The popover should close and selectedIcon should be updated
  });
});
