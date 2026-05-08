import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../SocialLinksEditor', () => ({
  SocialLinksEditor: ({ socialLinks, onChange }: any) => (
    <div data-testid="social-links-editor" onClick={() => onChange?.([{ platform: 'twitter', url: 'https://x.com' }])}>
      {socialLinks?.length || 0} links
    </div>
  ),
}));
vi.mock('../FooterLinksEditor', () => ({
  FooterLinksEditor: ({ footerLinks, onChange }: any) => (
    <div data-testid="footer-links-editor" onClick={() => onChange?.([{ label: 'Privacy', type: 'url', target: '/privacy' }])}>
      {footerLinks?.length || 0} links
    </div>
  ),
}));
vi.mock('../CTAEditor', () => ({ CTAEditor: () => <div data-testid="cta-editor" /> }));
vi.mock('lucide-react', async () => {
  const actual = await vi.importActual('lucide-react');
  return { ...actual, MousePointerClick: (_p: any) => <span /> };
});

import { SettingsEditor } from '../SettingsEditor';

const defaultPage = {
  id: 'p1',
  owner_id: 'u1',
  title: 'Test',
  sections: [],
  social_links: [],
  footer_links: [],
} as any;

describe('SettingsEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders "Footer Information" heading', () => {
    render(<SettingsEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByText('Footer Information')).toBeInTheDocument();
  });

  it('renders business name input', () => {
    render(<SettingsEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByLabelText('Business Name')).toBeInTheDocument();
  });

  it('calls setPage when business name changes', () => {
    const setPage = vi.fn();
    render(<SettingsEditor page={defaultPage} setPage={setPage} />);

    const input = screen.getByLabelText('Business Name');
    fireEvent.change(input, { target: { value: 'My Studio' } });

    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ business_name: 'My Studio' })
    );
  });

  it('renders business description textarea', () => {
    render(<SettingsEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByLabelText('Description')).toBeInTheDocument();
  });

  it('renders business address input', () => {
    render(<SettingsEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByLabelText('Address')).toBeInTheDocument();
  });

  it('renders business email input', () => {
    render(<SettingsEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
  });

  it('renders business phone input', () => {
    render(<SettingsEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByLabelText('Phone')).toBeInTheDocument();
  });

  it('renders business website input', () => {
    render(<SettingsEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByLabelText('Website')).toBeInTheDocument();
  });

  it('renders SocialLinksEditor', () => {
    render(<SettingsEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByTestId('social-links-editor')).toBeInTheDocument();
  });

  it('renders CTAEditor', () => {
    render(<SettingsEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByTestId('cta-editor')).toBeInTheDocument();
  });

  it('calls setPage when business_description changes (line 54)', () => {
    const setPage = vi.fn();
    render(<SettingsEditor page={defaultPage} setPage={setPage} />);
    const textarea = screen.getByLabelText('Description');
    fireEvent.change(textarea, { target: { value: 'Best dance school' } });
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ business_description: 'Best dance school' }),
    );
  });

  it('calls setPage when business_address changes (line 66)', () => {
    const setPage = vi.fn();
    render(<SettingsEditor page={defaultPage} setPage={setPage} />);
    const input = screen.getByLabelText('Address');
    fireEvent.change(input, { target: { value: '123 Main St' } });
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ business_address: '123 Main St' }),
    );
  });

  it('calls setPage when business_email changes (line 77)', () => {
    const setPage = vi.fn();
    render(<SettingsEditor page={defaultPage} setPage={setPage} />);
    const input = screen.getByLabelText('Email');
    fireEvent.change(input, { target: { value: 'hi@studio.com' } });
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ business_email: 'hi@studio.com' }),
    );
  });

  it('calls setPage when business_phone changes (line 89)', () => {
    const setPage = vi.fn();
    render(<SettingsEditor page={defaultPage} setPage={setPage} />);
    const input = screen.getByLabelText('Phone');
    fireEvent.change(input, { target: { value: '+1234567890' } });
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ business_phone: '+1234567890' }),
    );
  });

  it('calls setPage when business_website changes (line 99)', () => {
    const setPage = vi.fn();
    render(<SettingsEditor page={defaultPage} setPage={setPage} />);
    const input = screen.getByLabelText('Website');
    fireEvent.change(input, { target: { value: 'https://studio.com' } });
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ business_website: 'https://studio.com' }),
    );
  });

  it('renders Call-to-Action Options heading (line 111)', () => {
    render(<SettingsEditor page={defaultPage} setPage={vi.fn()} />);
    expect(screen.getByText('Call-to-Action Options')).toBeInTheDocument();
  });

  it('calls setPage with footer_links when FooterLinksEditor onChange fires (line 99)', async () => {
    const setPage = vi.fn();
    render(<SettingsEditor page={defaultPage} setPage={setPage} />);
    await userEvent.click(screen.getByTestId('footer-links-editor'));
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ footer_links: [{ label: 'Privacy', type: 'url', target: '/privacy' }] }),
    );
  });

  it('calls setPage with social_links when SocialLinksEditor onChange fires (line 111)', async () => {
    const setPage = vi.fn();
    render(<SettingsEditor page={defaultPage} setPage={setPage} />);
    await userEvent.click(screen.getByTestId('social-links-editor'));
    expect(setPage).toHaveBeenCalledWith(
      expect.objectContaining({ social_links: [{ platform: 'twitter', url: 'https://x.com' }] }),
    );
  });

  // --- Coverage: page?.footer_links || [] and page?.sections || [] fallback (lines 97-98) ---
  it('renders with page missing footer_links and sections properties', () => {
    const pageWithoutLinksAndSections = {
      id: 'p2',
      owner_id: 'u1',
      title: 'Minimal Page',
      social_links: [],
    } as any;
    render(<SettingsEditor page={pageWithoutLinksAndSections} setPage={vi.fn()} />);
    // FooterLinksEditor should receive empty arrays as fallback
    expect(screen.getByTestId('footer-links-editor')).toBeInTheDocument();
    expect(screen.getByTestId('footer-links-editor').textContent).toContain('0 links');
  });

  it('renders with page that has undefined footer_links', () => {
    const pageWithUndefined = {
      id: 'p3',
      owner_id: 'u1',
      title: 'No Footer',
      footer_links: undefined,
      sections: undefined,
      social_links: [],
    } as any;
    render(<SettingsEditor page={pageWithUndefined} setPage={vi.fn()} />);
    expect(screen.getByTestId('footer-links-editor')).toBeInTheDocument();
    expect(screen.getByTestId('footer-links-editor').textContent).toContain('0 links');
  });

  it('renders with page that has null-ish properties triggering || fallbacks', () => {
    const pageWithNulls = {
      id: 'p4',
      owner_id: 'u1',
      title: 'Nulls',
      business_name: null,
      business_description: null,
      business_address: null,
      business_email: null,
      business_phone: null,
      business_website: null,
      social_links: null,
    } as any;
    render(<SettingsEditor page={pageWithNulls} setPage={vi.fn()} />);
    // All inputs should render with empty values from the || "" fallbacks
    expect(screen.getByLabelText('Business Name')).toHaveValue('');
    expect(screen.getByLabelText('Description')).toHaveValue('');
    expect(screen.getByLabelText('Address')).toHaveValue('');
    expect(screen.getByLabelText('Email')).toHaveValue('');
    expect(screen.getByLabelText('Phone')).toHaveValue('');
    expect(screen.getByLabelText('Website')).toHaveValue('');
  });
});
