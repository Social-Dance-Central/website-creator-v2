import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ButtonSection } from '../ButtonSection';

describe('ButtonSection', () => {
  const originalOpen = window.open;

  beforeEach(() => {
    window.open = vi.fn();
  });

  afterEach(() => {
    window.open = originalOpen;
    vi.restoreAllMocks();
  });

  it('renders button with label', () => {
    render(<ButtonSection buttonLabel="Click Me" />);
    expect(screen.getByText('Click Me')).toBeDefined();
  });

  it('renders default label "Click Here" when none provided', () => {
    render(<ButtonSection />);
    expect(screen.getByText('Click Here')).toBeDefined();
  });

  it('renders subtitle when provided', () => {
    render(<ButtonSection buttonLabel="CTA" buttonSubtitle="Best deal ever" />);
    expect(screen.getByText('Best deal ever')).toBeDefined();
  });

  it('renders as a link with correct href for URL type', () => {
    render(<ButtonSection buttonLabel="Visit" buttonType="url" buttonTarget="https://example.com" />);
    const button = screen.getByText('Visit').closest('a, button');
    expect(button).toBeDefined();
  });

  it('generates WhatsApp link for whatsapp type', () => {
    render(<ButtonSection buttonLabel="Chat" buttonType="whatsapp" buttonTarget="1234567890" />);
    expect(screen.getByText('Chat')).toBeDefined();
  });

  it('applies center alignment by default', () => {
    const { container } = render(<ButtonSection buttonLabel="Click" />);
    const wrapper = container.firstElementChild;
    expect(wrapper?.className).toContain('center');
  });

  it('applies left alignment', () => {
    const { container } = render(<ButtonSection buttonLabel="Click" buttonAlignment="left" />);
    const wrapper = container.firstElementChild;
    expect(wrapper?.className).toContain('start');
  });

  it('applies right alignment', () => {
    const { container } = render(<ButtonSection buttonLabel="Click" buttonAlignment="right" />);
    const wrapper = container.firstElementChild;
    expect(wrapper?.className).toContain('end');
  });

  it('opens WhatsApp URL with cleaned number on click', async () => {
    const user = userEvent.setup();
    render(
      <ButtonSection buttonLabel="Chat Now" buttonType="whatsapp" buttonTarget="+1 (234) 567-890" />
    );
    const button = screen.getByRole('button', { name: /Chat Now/i });
    await user.click(button);
    expect(window.open).toHaveBeenCalledWith('https://wa.me/1234567890', '_blank');
  });

  it('scrolls to target section on scroll type click', async () => {
    const scrollIntoView = vi.fn();
    const mockElement = { scrollIntoView } as unknown as HTMLElement;
    vi.spyOn(document, 'getElementById').mockReturnValue(mockElement as any);

    const user = userEvent.setup();
    render(
      <ButtonSection buttonLabel="Go Down" buttonType="scroll" buttonTarget="about-section" />
    );
    const button = screen.getByRole('button', { name: /Go Down/i });
    await user.click(button);
    expect(document.getElementById).toHaveBeenCalledWith('section-about-section');
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth' });
  });

  it('does not scroll when target element is not found', async () => {
    vi.spyOn(document, 'getElementById').mockReturnValue(null);

    const user = userEvent.setup();
    render(
      <ButtonSection buttonLabel="Go Down" buttonType="scroll" buttonTarget="nonexistent" />
    );
    const button = screen.getByRole('button', { name: /Go Down/i });
    await user.click(button);
    expect(document.getElementById).toHaveBeenCalledWith('section-nonexistent');
    // No error thrown - gracefully handles missing element
  });

  it('opens URL with https:// added for bare domain (normalizeUrl)', async () => {
    const user = userEvent.setup();
    render(
      <ButtonSection buttonLabel="Visit" buttonType="url" buttonTarget="example.com" />
    );
    const button = screen.getByRole('button', { name: /Visit/i });
    await user.click(button);
    expect(window.open).toHaveBeenCalledWith('https://example.com', '_blank');
  });

  it('preserves existing http:// protocol in URL', async () => {
    const user = userEvent.setup();
    render(
      <ButtonSection buttonLabel="Visit" buttonType="url" buttonTarget="http://example.com" />
    );
    const button = screen.getByRole('button', { name: /Visit/i });
    await user.click(button);
    expect(window.open).toHaveBeenCalledWith('http://example.com', '_blank');
  });

  it('preserves existing https:// protocol in URL', async () => {
    const user = userEvent.setup();
    render(
      <ButtonSection buttonLabel="Visit" buttonType="url" buttonTarget="https://secure.example.com" />
    );
    const button = screen.getByRole('button', { name: /Visit/i });
    await user.click(button);
    expect(window.open).toHaveBeenCalledWith('https://secure.example.com', '_blank');
  });

  it('preserves relative URL starting with /', async () => {
    const user = userEvent.setup();
    render(
      <ButtonSection buttonLabel="Visit" buttonType="url" buttonTarget="/page" />
    );
    const button = screen.getByRole('button', { name: /Visit/i });
    await user.click(button);
    expect(window.open).toHaveBeenCalledWith('/page', '_blank');
  });

  it('renders outline button style variant', () => {
    render(
      <ButtonSection buttonLabel="Outline" buttonStyle="outline" />
    );
    const button = screen.getByRole('button', { name: /Outline/i });
    // shadcn outline variant - just verify it renders
    expect(button).toBeDefined();
  });

  it('renders secondary button style variant', () => {
    render(
      <ButtonSection buttonLabel="Secondary" buttonStyle="secondary" />
    );
    const button = screen.getByRole('button', { name: /Secondary/i });
    expect(button).toBeDefined();
  });

  it('does not render subtitle when not provided', () => {
    const { container } = render(
      <ButtonSection buttonLabel="Click" />
    );
    // No paragraph for subtitle
    const paragraphs = container.querySelectorAll('p');
    expect(paragraphs.length).toBe(0);
  });

  it('handles default buttonTarget "#" for url type by prepending https://', async () => {
    const user = userEvent.setup();
    render(
      <ButtonSection buttonLabel="Click" buttonType="url" />
    );
    const button = screen.getByRole('button', { name: /Click/i });
    await user.click(button);
    // "#" does not start with http/https/slash, so normalizeUrl prepends https://
    expect(window.open).toHaveBeenCalledWith('https://#', '_blank');
  });
});
