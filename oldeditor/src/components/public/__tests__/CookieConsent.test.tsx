import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CookieConsent } from '../CookieConsent';

// jsdom doesn't have proper localStorage, so we mock it
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: vi.fn((key: string) => store[key] ?? null),
    setItem: vi.fn((key: string, value: string) => { store[key] = value; }),
    removeItem: vi.fn((key: string) => { delete store[key]; }),
    clear: vi.fn(() => { store = {}; }),
    get length() { return Object.keys(store).length; },
    key: vi.fn((i: number) => Object.keys(store)[i] ?? null),
  };
})();
vi.stubGlobal('localStorage', localStorageMock);

const defaultProps = {
  effectiveColorPrimary: '#3B82F6',
  effectiveColorFooterBg: '#1E293B',
  effectiveColorBorder: '#334155',
  effectiveColorText: '#FFFFFF',
  effectiveColorSecondaryText: '#94A3B8',
};

describe('CookieConsent', () => {
  beforeEach(() => {
    localStorageMock.clear();
    vi.clearAllMocks();
  });

  it('renders Manage Cookies button', () => {
    render(<CookieConsent {...defaultProps} />);
    expect(screen.getByText('Manage Cookies')).toBeDefined();
  });

  it('opens dialog when Manage Cookies is clicked', async () => {
    const user = userEvent.setup();
    render(<CookieConsent {...defaultProps} />);

    await user.click(screen.getByText('Manage Cookies'));

    expect(screen.getByText('Cookie Preferences')).toBeDefined();
    expect(screen.getByText('Essential')).toBeDefined();
    expect(screen.getByText('Analytics')).toBeDefined();
    expect(screen.getByText('Marketing')).toBeDefined();
  });

  it('renders cookie category descriptions', async () => {
    const user = userEvent.setup();
    render(<CookieConsent {...defaultProps} />);

    await user.click(screen.getByText('Manage Cookies'));

    expect(screen.getByText('Required for the website to function. Cannot be disabled.')).toBeDefined();
    expect(screen.getByText('Help us understand how visitors interact with our website.')).toBeDefined();
    expect(screen.getByText('Used for targeted advertising and measuring ad effectiveness.')).toBeDefined();
  });

  it('renders Save Preferences and Cancel buttons in dialog', async () => {
    const user = userEvent.setup();
    render(<CookieConsent {...defaultProps} />);

    await user.click(screen.getByText('Manage Cookies'));

    expect(screen.getByText(/Save Preferences/)).toBeDefined();
    expect(screen.getByText('Cancel')).toBeDefined();
  });

  it('saves preferences to localStorage on save', async () => {
    const user = userEvent.setup();
    render(<CookieConsent {...defaultProps} />);

    await user.click(screen.getByText('Manage Cookies'));

    // Click Save Preferences
    await user.click(screen.getByText(/Save Preferences/));

    expect(localStorageMock.setItem).toHaveBeenCalledWith(
      'cookie_preferences',
      expect.any(String)
    );

    // Parse the saved data to verify structure
    const savedCall = localStorageMock.setItem.mock.calls.find(
      (call: string[]) => call[0] === 'cookie_preferences'
    );
    const savedData = JSON.parse(savedCall![1]);
    expect(savedData.essential).toBe(true);
    expect(savedData.analytics).toBe(false);
    expect(savedData.marketing).toBe(false);
    expect(savedData.savedAt).toBeDefined();
  });

  it('closes dialog on save', async () => {
    const user = userEvent.setup();
    render(<CookieConsent {...defaultProps} />);

    await user.click(screen.getByText('Manage Cookies'));
    expect(screen.getByText('Cookie Preferences')).toBeDefined();

    await user.click(screen.getByText(/Save Preferences/));

    // Dialog should be closed - Cookie Preferences title should not be visible
    expect(screen.queryByText('Cookie Preferences')).toBeNull();
  });

  it('closes dialog on cancel', async () => {
    const user = userEvent.setup();
    render(<CookieConsent {...defaultProps} />);

    await user.click(screen.getByText('Manage Cookies'));
    expect(screen.getByText('Cookie Preferences')).toBeDefined();

    await user.click(screen.getByText('Cancel'));

    expect(screen.queryByText('Cookie Preferences')).toBeNull();
  });

  it('loads saved preferences from localStorage', async () => {
    const user = userEvent.setup();

    // Pre-populate localStorage with saved preferences
    localStorageMock.setItem('cookie_preferences', JSON.stringify({
      essential: true,
      analytics: true,
      marketing: true,
      savedAt: '2025-01-01T00:00:00.000Z',
    }));
    localStorageMock.setItem.mockClear();

    render(<CookieConsent {...defaultProps} />);

    await user.click(screen.getByText('Manage Cookies'));

    // All three switches should be checked (essential always, analytics+marketing from saved)
    const switches = screen.getAllByRole('switch');
    // Essential switch (always checked)
    expect(switches[0]).toHaveAttribute('data-state', 'checked');
    // Analytics switch (loaded as true)
    expect(switches[1]).toHaveAttribute('data-state', 'checked');
    // Marketing switch (loaded as true)
    expect(switches[2]).toHaveAttribute('data-state', 'checked');
  });

  it('resets to saved values on cancel', async () => {
    const user = userEvent.setup();

    // Pre-populate with analytics=true, marketing=false
    localStorageMock.setItem('cookie_preferences', JSON.stringify({
      essential: true,
      analytics: true,
      marketing: false,
      savedAt: '2025-01-01T00:00:00.000Z',
    }));
    localStorageMock.setItem.mockClear();

    render(<CookieConsent {...defaultProps} />);

    await user.click(screen.getByText('Manage Cookies'));

    // Toggle analytics off
    const analyticsSwitch = screen.getAllByRole('switch')[1];
    await user.click(analyticsSwitch);

    // Cancel - should reset to saved values
    await user.click(screen.getByText('Cancel'));

    // Reopen dialog
    await user.click(screen.getByText('Manage Cookies'));

    // Analytics should be back to checked (saved value)
    const switches = screen.getAllByRole('switch');
    expect(switches[1]).toHaveAttribute('data-state', 'checked');
  });

  it('resets to defaults on cancel when no saved preferences', async () => {
    const user = userEvent.setup();
    render(<CookieConsent {...defaultProps} />);

    await user.click(screen.getByText('Manage Cookies'));

    // Toggle analytics on
    const analyticsSwitch = screen.getAllByRole('switch')[1];
    await user.click(analyticsSwitch);

    // Cancel - should reset to defaults (false)
    await user.click(screen.getByText('Cancel'));

    // Reopen dialog
    await user.click(screen.getByText('Manage Cookies'));

    // Analytics should be unchecked (default)
    const switches = screen.getAllByRole('switch');
    expect(switches[1]).toHaveAttribute('data-state', 'unchecked');
  });

  it('applies color styles to Manage Cookies button', () => {
    render(<CookieConsent {...defaultProps} />);
    const button = screen.getByText('Manage Cookies');
    // jsdom converts hex to rgb
    expect(button.getAttribute('style')).toContain('color');
    expect(button.getAttribute('style')).toContain('rgb(148, 163, 184)');
  });

  it('essential switch is always disabled', async () => {
    const user = userEvent.setup();
    render(<CookieConsent {...defaultProps} />);

    await user.click(screen.getByText('Manage Cookies'));

    const essentialSwitch = screen.getAllByRole('switch')[0];
    expect(essentialSwitch).toBeDisabled();
  });

  it('analytics and marketing switches are enabled', async () => {
    const user = userEvent.setup();
    render(<CookieConsent {...defaultProps} />);

    await user.click(screen.getByText('Manage Cookies'));

    const switches = screen.getAllByRole('switch');
    expect(switches[1]).not.toBeDisabled();
    expect(switches[2]).not.toBeDisabled();
  });

  it('handles invalid JSON in localStorage on init gracefully', () => {
    // Pre-populate with invalid JSON
    localStorageMock.setItem('cookie_preferences', 'not valid json');
    localStorageMock.setItem.mockClear();

    // Should not throw - the catch block handles it
    render(<CookieConsent {...defaultProps} />);
    expect(screen.getByText('Manage Cookies')).toBeDefined();
  });

  it('handles invalid JSON in localStorage on cancel gracefully', async () => {
    const user = userEvent.setup();

    // Pre-populate with invalid JSON
    localStorageMock.setItem('cookie_preferences', '{bad json}');
    localStorageMock.setItem.mockClear();

    render(<CookieConsent {...defaultProps} />);

    await user.click(screen.getByText('Manage Cookies'));
    await user.click(screen.getByText('Cancel'));

    // Should not throw - resets to defaults
    expect(screen.queryByText('Cookie Preferences')).toBeNull();
  });
});
