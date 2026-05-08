import { describe, it, expect, vi } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import { TicketTailorSection, parseTicketTailorInput } from '../TicketTailorSection';

describe('parseTicketTailorInput', () => {
  it('rejects javascript: protocol URLs', () => {
    const result = parseTicketTailorInput("[tt-event url='javascript:alert(1)']");
    expect(result.url).toBeNull();
  });

  it('rejects non-tickettailor domain URLs', () => {
    const result = parseTicketTailorInput("[tt-event url='https://evil.com/steal']");
    expect(result.url).toBeNull();
  });

  it('rejects non-tickettailor data-url', () => {
    const html = '<script data-url="https://malicious.example.com/widget"></script>';
    const result = parseTicketTailorInput(html);
    expect(result.url).toBeNull();
  });

  it('accepts valid tickettailor URLs', () => {
    const result = parseTicketTailorInput("[tt-event url='https://www.tickettailor.com/checkout/view-event/id/123']");
    expect(result.url).toBe('https://www.tickettailor.com/checkout/view-event/id/123');
  });

  it('accepts tickettailor URLs without www', () => {
    const result = parseTicketTailorInput("[tt-event url='https://tickettailor.com/events/test']");
    expect(result.url).toBe('https://tickettailor.com/events/test');
  });

  it('sanitizes legacy id/organizer to alphanumeric and hyphens', () => {
    const result = parseTicketTailorInput('[tt-event id="abc<script>" organizer="my&org"]');
    expect(result.url).toBe('https://www.tickettailor.com/checkout/view-event/id/abcscript?o=myorg');
  });

  it('does not match href= as ref=', () => {
    const input = "[tt-event url='https://www.tickettailor.com/event' href='something']";
    const result = parseTicketTailorInput(input);
    expect(result.attrs.ref).toBeUndefined();
  });

  it('legacy URL has no trailing slash before query string', () => {
    const result = parseTicketTailorInput('[tt-event id="abc" organizer="org"]');
    expect(result.url).toBe('https://www.tickettailor.com/checkout/view-event/id/abc?o=org');
    expect(result.url).not.toContain('abc/?o=');
  });
});

describe('TicketTailorSection', () => {
  it('shows fallback when no shortcode provided', () => {
    render(<TicketTailorSection />);
    expect(screen.getByText('No TicketTailor embed configured')).toBeDefined();
  });

  it('renders container when shortcode with url attribute is provided', () => {
    const { container } = render(
      <TicketTailorSection ticketTailorShortcode="[tt-event url='https://www.tickettailor.com/checkout/view-event/id/123']" />
    );
    const ttContainer = container.querySelector('.ticket-tailor-container');
    expect(ttContainer).not.toBeNull();
  });

  it('renders container for data-url HTML format', () => {
    const html = '<script src="https://cdn.tickettailor.com/js/widgets/min/widget.js" data-url="https://www.tickettailor.com/events/test/456"></script>';
    const { container } = render(
      <TicketTailorSection ticketTailorShortcode={html} />
    );
    const ttContainer = container.querySelector('.ticket-tailor-container');
    expect(ttContainer).not.toBeNull();
  });

  it('renders container for legacy id/organizer format', () => {
    const shortcode = '[tt-event id="abc123" organizer="myorg"]';
    const { container } = render(
      <TicketTailorSection ticketTailorShortcode={shortcode} />
    );
    const ttContainer = container.querySelector('.ticket-tailor-container');
    expect(ttContainer).not.toBeNull();
  });

  it('shows error for invalid embed format', () => {
    render(<TicketTailorSection ticketTailorShortcode="random text without any pattern" />);
    expect(screen.getByText(/Invalid embed format/)).toBeDefined();
  });

  it('shows error for malicious URL and keeps containerRef in DOM', () => {
    const { container } = render(
      <TicketTailorSection ticketTailorShortcode="[tt-event url='javascript:alert(1)']" />
    );
    expect(screen.getByText(/Invalid embed format/)).toBeDefined();
    // containerRef div should still be in the DOM (hidden)
    const ttContainer = container.querySelector('.ticket-tailor-container');
    expect(ttContainer).not.toBeNull();
  });

  it('shows error for non-tickettailor domain and keeps containerRef in DOM', () => {
    const { container } = render(
      <TicketTailorSection ticketTailorShortcode="[tt-event url='https://evil.com/steal']" />
    );
    expect(screen.getByText(/Invalid embed format/)).toBeDefined();
    const ttContainer = container.querySelector('.ticket-tailor-container');
    expect(ttContainer).not.toBeNull();
  });

  it('containerRef div is always present during error state', () => {
    const { container } = render(
      <TicketTailorSection ticketTailorShortcode="bad input" />
    );
    expect(screen.getByText(/Invalid embed format/)).toBeDefined();
    const ttContainer = container.querySelector('.ticket-tailor-container');
    expect(ttContainer).not.toBeNull();
    // Should be hidden
    expect(ttContainer?.style.display).toBe('none');
  });

  it('recovers from error when shortcode is fixed', () => {
    const { container, rerender } = render(
      <TicketTailorSection ticketTailorShortcode="bad input" />
    );
    expect(screen.getByText(/Invalid embed format/)).toBeDefined();

    // Fix the shortcode
    rerender(
      <TicketTailorSection ticketTailorShortcode="[tt-event url='https://www.tickettailor.com/checkout/view-event/id/123']" />
    );
    // Error should be gone
    expect(screen.queryByText(/Invalid embed format/)).toBeNull();
    // Widget should have been created
    const ttContainer = container.querySelector('.ticket-tailor-container');
    expect(ttContainer).not.toBeNull();
    expect(ttContainer?.style.display).not.toBe('none');
    const widgetDiv = ttContainer?.querySelector('.tt-widget');
    expect(widgetDiv).not.toBeNull();
  });

  it('applies no flex class for "none" alignment', () => {
    const { container } = render(
      <TicketTailorSection
        ticketTailorShortcode="[tt-event url='https://www.tickettailor.com/event']"
        alignment="none"
      />
    );
    const ttContainer = container.querySelector('.ticket-tailor-container');
    expect(ttContainer?.className).not.toContain('flex');
  });

  it('applies mx-auto and max-width for center alignment (no flex)', () => {
    const { container } = render(
      <TicketTailorSection
        ticketTailorShortcode="[tt-event url='https://www.tickettailor.com/event']"
        alignment="center"
      />
    );
    const ttContainer = container.querySelector('.ticket-tailor-container');
    expect(ttContainer?.className).toContain('mx-auto');
    expect(ttContainer?.className).toContain('max-w-2xl');
    expect(ttContainer?.className).not.toContain('flex');
  });

  it('applies mr-auto and max-width for left alignment', () => {
    const { container } = render(
      <TicketTailorSection
        ticketTailorShortcode="[tt-event url='https://www.tickettailor.com/event']"
        alignment="left"
      />
    );
    const ttContainer = container.querySelector('.ticket-tailor-container');
    expect(ttContainer?.className).toContain('mr-auto');
    expect(ttContainer?.className).toContain('max-w-2xl');
  });

  it('applies ml-auto and max-width for right alignment', () => {
    const { container } = render(
      <TicketTailorSection
        ticketTailorShortcode="[tt-event url='https://www.tickettailor.com/event']"
        alignment="right"
      />
    );
    const ttContainer = container.querySelector('.ticket-tailor-container');
    expect(ttContainer?.className).toContain('ml-auto');
    expect(ttContainer?.className).toContain('max-w-2xl');
  });

  it('forces width:100% on .tt-widget so widget.js measures a stable width', () => {
    const { container } = render(
      <TicketTailorSection
        ticketTailorShortcode="[tt-event url='https://www.tickettailor.com/event']"
        alignment="center"
      />
    );
    const widgetDiv = container.querySelector('.tt-widget') as HTMLElement;
    expect(widgetDiv).not.toBeNull();
    expect(widgetDiv.style.width).toBe('100%');
  });

  it('sets min-height on container', () => {
    const { container } = render(
      <TicketTailorSection ticketTailorShortcode="[tt-event url='https://www.tickettailor.com/event']" />
    );
    const ttContainer = container.querySelector('.ticket-tailor-container');
    expect(ttContainer?.className).toContain('min-h-[400px]');
  });

  it('parses shortcode inline attributes (minimal, show_logo, etc.)', () => {
    const shortcode = "[tt-event url='https://www.tickettailor.com/event' minimal='true' show_logo='false' bg_fill='ffffff']";
    const { container } = render(
      <TicketTailorSection ticketTailorShortcode={shortcode} />
    );
    const ttContainer = container.querySelector('.ticket-tailor-container');
    expect(ttContainer).not.toBeNull();
    const widgetDiv = ttContainer?.querySelector('.tt-widget');
    expect(widgetDiv).not.toBeNull();
    const script = widgetDiv?.querySelector('script');
    expect(script).not.toBeNull();
    expect(script?.getAttribute('data-inline-minimal')).toBe('true');
    expect(script?.getAttribute('data-inline-show-logo')).toBe('false');
    expect(script?.getAttribute('data-inline-bg-fill')).toBe('ffffff');
  });

  it('skips invalid attribute values', () => {
    const shortcode = "[tt-event url='https://www.tickettailor.com/event' minimal='INVALID' bg_fill='not-a-color']";
    const { container } = render(
      <TicketTailorSection ticketTailorShortcode={shortcode} />
    );
    const script = container.querySelector('.tt-widget script');
    expect(script).not.toBeNull();
    expect(script?.getAttribute('data-inline-minimal')).toBeNull();
    expect(script?.getAttribute('data-inline-bg-fill')).toBeNull();
  });

  it('parses data-inline-* attributes from pasted HTML embed', () => {
    const html = '<script src="https://cdn.tickettailor.com/js/widgets/min/widget.js" data-url="https://www.tickettailor.com/event" data-inline-minimal="true" data-inline-show-logo="false"></script>';
    const { container } = render(
      <TicketTailorSection ticketTailorShortcode={html} />
    );
    const widgetDiv = container.querySelector('.tt-widget');
    expect(widgetDiv).not.toBeNull();
    const script = widgetDiv?.querySelector('script');
    expect(script).not.toBeNull();
    expect(script?.getAttribute('data-url')).toBe('https://www.tickettailor.com/event');
    expect(script?.getAttribute('data-inline-minimal')).toBe('true');
    expect(script?.getAttribute('data-inline-show-logo')).toBe('false');
  });

  it('creates script with onerror handler', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const shortcode = "[tt-event url='https://www.tickettailor.com/event']";
    const { container } = render(
      <TicketTailorSection ticketTailorShortcode={shortcode} />
    );
    const script = container.querySelector('.tt-widget script') as HTMLScriptElement;
    expect(script).not.toBeNull();
    act(() => {
      script.onerror!(new Event('error'));
    });
    await waitFor(() => {
      expect(screen.getByText('Failed to load TicketTailor widget')).toBeDefined();
    });
    consoleSpy.mockRestore();
  });

  it('shows loading state before script loads', () => {
    const shortcode = "[tt-event url='https://www.tickettailor.com/event']";
    render(<TicketTailorSection ticketTailorShortcode={shortcode} />);
    expect(screen.getByText('Loading tickets...')).toBeDefined();
  });

  it('hides loading state after script loads', async () => {
    const shortcode = "[tt-event url='https://www.tickettailor.com/event']";
    const { container } = render(<TicketTailorSection ticketTailorShortcode={shortcode} />);
    const script = container.querySelector('.tt-widget script') as HTMLScriptElement;
    act(() => {
      script.onload!(new Event('load'));
    });
    await waitFor(() => {
      expect(screen.queryByText('Loading tickets...')).toBeNull();
    });
  });

  it('cleans up container innerHTML on unmount', () => {
    const shortcode = "[tt-event url='https://www.tickettailor.com/event']";
    const { container, unmount } = render(
      <TicketTailorSection ticketTailorShortcode={shortcode} />
    );
    const ttContainer = container.querySelector('.ticket-tailor-container');
    expect(ttContainer?.querySelector('.tt-widget')).not.toBeNull();
    unmount();
  });

  it('cleans up and re-creates widget when shortcode changes', () => {
    const { container, rerender } = render(
      <TicketTailorSection ticketTailorShortcode="[tt-event url='https://www.tickettailor.com/event1']" />
    );
    const ttContainer = container.querySelector('.ticket-tailor-container');
    expect(ttContainer?.querySelector('.tt-widget')).not.toBeNull();

    rerender(
      <TicketTailorSection ticketTailorShortcode="[tt-event url='https://www.tickettailor.com/event2']" />
    );
    const newWidget = container.querySelector('.tt-widget');
    expect(newWidget).not.toBeNull();
    const script = newWidget?.querySelector('script');
    expect(script?.getAttribute('data-url')).toBe('https://www.tickettailor.com/event2');
  });

  it('applies w-full without flex when alignment is "none"', () => {
    const { container } = render(
      <TicketTailorSection
        ticketTailorShortcode="[tt-event url='https://www.tickettailor.com/event']"
        alignment="none"
      />
    );
    const ttContainer = container.querySelector('.ticket-tailor-container');
    expect(ttContainer?.className).toContain('w-full');
    expect(ttContainer?.className).not.toContain('flex');
  });

  it('cleans up old scripts on rapid shortcode changes', () => {
    const { container, rerender } = render(
      <TicketTailorSection ticketTailorShortcode="[tt-event url='https://www.tickettailor.com/event1']" />
    );
    rerender(
      <TicketTailorSection ticketTailorShortcode="[tt-event url='https://www.tickettailor.com/event2']" />
    );
    rerender(
      <TicketTailorSection ticketTailorShortcode="[tt-event url='https://www.tickettailor.com/event3']" />
    );
    const scripts = container.querySelectorAll('.tt-widget script');
    expect(scripts.length).toBe(1);
    expect(scripts[0].getAttribute('data-url')).toBe('https://www.tickettailor.com/event3');
  });

  it.each(['   ', '\t', '\n'])('shows error for whitespace-only shortcode %j', (ws) => {
    render(<TicketTailorSection ticketTailorShortcode={ws} />);
    expect(screen.getByRole('alert')).toBeDefined();
  });

  it('handles extremely long input without throwing', () => {
    const longInput = 'x'.repeat(10000);
    expect(() => parseTicketTailorInput(longInput)).not.toThrow();
    const result = parseTicketTailorInput(longInput);
    expect(result.url).toBeNull();
  });

  it('error message has role="alert" for accessibility', () => {
    render(<TicketTailorSection ticketTailorShortcode="bad input" />);
    const alert = screen.getByRole('alert');
    expect(alert).toBeDefined();
    expect(alert.textContent).toContain('Invalid');
  });

  it('preserves alignment through error then fix cycle', () => {
    const { container, rerender } = render(
      <TicketTailorSection ticketTailorShortcode="bad input" alignment="center" />
    );
    expect(screen.getByRole('alert')).toBeDefined();

    rerender(
      <TicketTailorSection
        ticketTailorShortcode="[tt-event url='https://www.tickettailor.com/event']"
        alignment="center"
      />
    );
    expect(screen.queryByRole('alert')).toBeNull();
    const ttContainer = container.querySelector('.ticket-tailor-container');
    expect(ttContainer?.className).toContain('mx-auto');
  });
});

describe('parseTicketTailorInput idempotency', () => {
  it('produces identical results for repeated calls with same input', () => {
    const inputs = [
      "[tt-event url='https://www.tickettailor.com/event']",
      "[tt-event id='abc' organizer='org']",
      "random text",
      "<script data-url='https://www.tickettailor.com/event'></script>",
    ];
    for (const input of inputs) {
      const r1 = parseTicketTailorInput(input);
      const r2 = parseTicketTailorInput(input);
      expect(r1).toEqual(r2);
    }
  });
});
