import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LinksSection } from '../LinksSection';

vi.mock('@/lib/public/urlUtils', () => ({
  normalizeUrl: vi.fn((url: string) => url.startsWith('http') ? url : `https://${url}`),
}));

const mockOpen = vi.fn();
const mockScrollIntoView = vi.fn();

describe('LinksSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.open = mockOpen;
  });

  it('shows "No links added yet" when empty', () => {
    render(<LinksSection links={[]} />);
    expect(screen.getByText('No links added yet')).toBeInTheDocument();
  });

  it('renders link buttons for each link', () => {
    const links = [
      { label: 'Website', type: 'url' as const, target: 'https://example.com' },
      { label: 'Chat', type: 'whatsapp' as const, target: '1234567890' },
      { label: 'Go Down', type: 'scroll' as const, target: 'about' },
    ];
    render(<LinksSection links={links} />);
    expect(screen.getByText('Website')).toBeInTheDocument();
    expect(screen.getByText('Chat')).toBeInTheDocument();
    expect(screen.getByText('Go Down')).toBeInTheDocument();
  });

  it('opens URL in new tab for url type links', async () => {
    const user = userEvent.setup();
    const links = [
      { label: 'Visit', type: 'url' as const, target: 'https://example.com' },
    ];
    render(<LinksSection links={links} />);
    await user.click(screen.getByText('Visit'));
    expect(mockOpen).toHaveBeenCalledWith('https://example.com', '_blank');
  });

  it('opens WhatsApp URL for whatsapp type links', async () => {
    const user = userEvent.setup();
    const links = [
      { label: 'WhatsApp', type: 'whatsapp' as const, target: '+1-234-567-890' },
    ];
    render(<LinksSection links={links} />);
    await user.click(screen.getByText('WhatsApp'));
    expect(mockOpen).toHaveBeenCalledWith('https://wa.me/1234567890', '_blank');
  });

  it('scrolls to section for scroll type links', async () => {
    const user = userEvent.setup();
    const mockElement = document.createElement('div');
    mockElement.id = 'section-about';
    mockElement.scrollIntoView = mockScrollIntoView;
    document.body.appendChild(mockElement);

    const links = [
      { label: 'About', type: 'scroll' as const, target: 'about' },
    ];
    render(<LinksSection links={links} />);
    await user.click(screen.getByText('About'));
    expect(mockScrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth' });

    document.body.removeChild(mockElement);
  });

  it('does not throw when scroll target element is not found', async () => {
    const user = userEvent.setup();
    const links = [
      { label: 'Missing', type: 'scroll' as const, target: 'nonexistent-section' },
    ];
    render(<LinksSection links={links} />);
    // Click should not throw even though the element doesn't exist in the DOM
    await user.click(screen.getByText('Missing'));
    // window.open should NOT have been called (scroll type doesn't use window.open)
    expect(mockOpen).not.toHaveBeenCalled();
  });

  it('renders ExternalLink icon for url type', () => {
    const links = [
      { label: 'Visit Site', type: 'url' as const, target: 'https://example.com' },
    ];
    const { container } = render(<LinksSection links={links} />);
    // ExternalLink from lucide renders an SVG with class containing lucide-external-link
    const svg = container.querySelector('svg.lucide-external-link');
    expect(svg).toBeInTheDocument();
  });

  it('renders MessageCircle icon for whatsapp type', () => {
    const links = [
      { label: 'Chat', type: 'whatsapp' as const, target: '1234567890' },
    ];
    const { container } = render(<LinksSection links={links} />);
    const svg = container.querySelector('svg.lucide-message-circle');
    expect(svg).toBeInTheDocument();
  });

  it('renders ChevronDown icon for scroll type', () => {
    const links = [
      { label: 'Scroll', type: 'scroll' as const, target: 'section1' },
    ];
    const { container } = render(<LinksSection links={links} />);
    const svg = container.querySelector('svg.lucide-chevron-down');
    expect(svg).toBeInTheDocument();
  });
});
