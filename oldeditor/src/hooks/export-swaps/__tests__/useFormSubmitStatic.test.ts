import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useFormSubmitStatic } from '../useFormSubmitStatic';

// Mock fetch
const mockFetch = vi.fn();
global.fetch = mockFetch;

// Mock toast
const mockToast = vi.fn();
vi.mock('@/hooks/public/use-toast', () => ({
  useToast: () => ({ toast: mockToast })
}));

// Mock localStorage
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: vi.fn((key: string) => store[key] || null),
    setItem: vi.fn((key: string, value: string) => { store[key] = value; }),
    removeItem: vi.fn((key: string) => { delete store[key]; }),
    clear: vi.fn(() => { store = {}; }),
    get store() { return store; }
  };
})();

Object.defineProperty(window, 'localStorage', { value: localStorageMock });

// Default props factory
const createDefaultProps = (overrides = {}) => ({
  fields: [] as { id: string; label: string; type: 'text' | 'email' | 'phone' | 'textarea' | 'select' | 'date' | 'checkbox' | 'file'; required: boolean; options?: string[] }[],
  formData: {},
  setFormData: vi.fn(),
  setFileNames: vi.fn(),
  honeypot: '',
  spamProtection: {},
  notificationEmail: 'admin@example.com',
  ...overrides
});

describe('useFormSubmitStatic', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorageMock.clear();
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ success: true })
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ==========================================
  // Initialization
  // ==========================================
  describe('initialization', () => {
    it('returns isSubmitting as false initially', () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps()));
      expect(result.current.isSubmitting).toBe(false);
    });

    it('returns isSubmitted as false initially', () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps()));
      expect(result.current.isSubmitted).toBe(false);
    });

    it('returns empty errors object initially', () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps()));
      expect(result.current.errors).toEqual({});
    });

    it('returns formLoadTime ref with a timestamp', () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps()));
      expect(result.current.formLoadTime.current).toBeGreaterThan(0);
    });

    it('returns setIsSubmitted function', () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps()));
      expect(typeof result.current.setIsSubmitted).toBe('function');
    });

    it('returns setErrors function', () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps()));
      expect(typeof result.current.setErrors).toBe('function');
    });
  });

  // ==========================================
  // Happy Path -- with notificationEmail (uses /api/submit-form)
  // ==========================================
  describe('happy path submission (notificationEmail)', () => {
    it('submits to /api/submit-form when notificationEmail is set and no formAction', async () => {
      const setFormData = vi.fn();
      const setFileNames = vi.fn();

      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        formData: { name: 'Jane Doe' },
        fields: [{ id: 'name', label: 'Name', type: 'text', required: true }],
        setFormData,
        setFileNames,
        notificationEmail: 'admin@example.com',
        formTitle: 'Contact Us',
        pageTitle: 'Dance Studio',
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(mockFetch).toHaveBeenCalledWith('/api/submit-form', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: expect.any(String)
      });

      const body = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(body.notificationEmail).toBe('admin@example.com');
      expect(body.formTitle).toBe('Contact Us');
      expect(body.pageTitle).toBe('Dance Studio');
      expect(body.formData.name).toBe('Jane Doe');
      expect(body.fields).toEqual([{ id: 'name', label: 'Name', type: 'text' }]);
    });

    it('sets isSubmitted to true on successful submission', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.isSubmitted).toBe(true);
    });

    it('resets formData and fileNames on success', async () => {
      const setFormData = vi.fn();
      const setFileNames = vi.fn();

      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        formData: { name: 'Test' },
        setFormData,
        setFileNames,
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(setFormData).toHaveBeenCalledWith({});
      expect(setFileNames).toHaveBeenCalledWith({});
    });

    it('clears errors before submitting', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        fields: [{ id: 'name', label: 'Name', type: 'text', required: true }],
        formData: {},
        spamProtection: { enableTimeCheck: false }
      })));

      // First submit -- triggers validation error
      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });
      expect(result.current.errors.name).toBe('Name is required');

      // Second submit with valid data -- errors should be cleared
      const { result: result2 } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        fields: [{ id: 'name', label: 'Name', type: 'text', required: true }],
        formData: { name: 'John' },
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result2.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });
      expect(result2.current.errors).toEqual({});
    });

    it('sets isSubmitting to false after completion', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.isSubmitting).toBe(false);
    });

    it('calls preventDefault on the event', async () => {
      const preventDefault = vi.fn();
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault } as any);
      });

      expect(preventDefault).toHaveBeenCalledTimes(1);
    });
  });

  // ==========================================
  // Happy Path -- with formAction (external URL)
  // ==========================================
  describe('happy path submission (formAction)', () => {
    it('submits to formAction URL when provided', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        formAction: 'https://formspree.io/f/abc123',
        notificationEmail: undefined,
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(mockFetch).toHaveBeenCalledWith('https://formspree.io/f/abc123', expect.any(Object));
    });

    it('prefers formAction over notificationEmail when both provided', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        formAction: 'https://external.com/submit',
        notificationEmail: 'admin@example.com',
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(mockFetch).toHaveBeenCalledWith('https://external.com/submit', expect.any(Object));
    });
  });

  // ==========================================
  // No endpoint -- no formAction, no notificationEmail
  // ==========================================
  describe('no endpoint fallback', () => {
    it('does not call fetch when neither formAction nor notificationEmail is set', async () => {
      const setFormData = vi.fn();
      const setFileNames = vi.fn();

      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        formAction: undefined,
        notificationEmail: undefined,
        setFormData,
        setFileNames,
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(mockFetch).not.toHaveBeenCalled();
      expect(result.current.isSubmitted).toBe(true);
      expect(setFormData).toHaveBeenCalledWith({});
      expect(setFileNames).toHaveBeenCalledWith({});
    });
  });

  // ==========================================
  // Validation -- required fields
  // ==========================================
  describe('validation (required fields)', () => {
    it('shows error for required text field with empty value', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        fields: [{ id: 'name', label: 'Name', type: 'text', required: true }],
        formData: { name: '' },
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors.name).toBe('Name is required');
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('shows error for required text field with undefined value', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        fields: [{ id: 'name', label: 'Name', type: 'text', required: true }],
        formData: {},
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors.name).toBe('Name is required');
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('shows error for required text field with whitespace only', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        fields: [{ id: 'name', label: 'Name', type: 'text', required: true }],
        formData: { name: '   ' },
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors.name).toBe('Name is required');
    });

    it('shows error for required checkbox with no selections', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        fields: [{ id: 'styles', label: 'Dance Styles', type: 'checkbox', required: true, options: ['Salsa', 'Bachata'] }],
        formData: { styles: [] },
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors.styles).toBe('Please select at least one option');
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('skips validation for non-required empty fields', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        fields: [{ id: 'nickname', label: 'Nickname', type: 'text', required: false }],
        formData: {},
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors).toEqual({});
      expect(mockFetch).toHaveBeenCalled();
    });

    it('shows multiple errors for multiple invalid fields', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        fields: [
          { id: 'name', label: 'Name', type: 'text', required: true },
          { id: 'email', label: 'Email', type: 'email', required: true },
        ],
        formData: {},
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors.name).toBe('Name is required');
      expect(result.current.errors.email).toBe('Email is required');
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  // ==========================================
  // Validation -- email format
  // ==========================================
  describe('validation (email format)', () => {
    it('rejects invalid email format', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        fields: [{ id: 'email', label: 'Email', type: 'email', required: true }],
        formData: { email: 'not-an-email' },
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors.email).toBe('Please enter a valid email address');
    });

    it('accepts valid email format', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        fields: [{ id: 'email', label: 'Email', type: 'email', required: true }],
        formData: { email: 'user@domain.com' },
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors.email).toBeUndefined();
    });

    it('rejects email without domain', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        fields: [{ id: 'email', label: 'Email', type: 'email', required: true }],
        formData: { email: 'user@' },
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors.email).toBe('Please enter a valid email address');
    });
  });

  // ==========================================
  // Rate Limiting
  // ==========================================
  describe('rate limiting', () => {
    it('allows submission when no prior submissions', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        spamProtection: { enableTimeCheck: false, maxSubmissionsPerHour: 5 }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors._form).toBeUndefined();
      expect(mockFetch).toHaveBeenCalled();
    });

    it('blocks submission when rate limit exceeded', async () => {
      const timestamp = Date.now();
      localStorageMock.setItem('form_submissions_count', JSON.stringify({ count: 5, timestamp }));

      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        spamProtection: { enableTimeCheck: false, maxSubmissionsPerHour: 5 }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors._form).toBe('Too many submissions. Please try again later.');
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('allows submission when rate limit expired (> 1 hour ago)', async () => {
      const twoHoursAgo = Date.now() - (2 * 60 * 60 * 1000);
      localStorageMock.setItem('form_submissions_count', JSON.stringify({ count: 100, timestamp: twoHoursAgo }));

      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        spamProtection: { enableTimeCheck: false, maxSubmissionsPerHour: 5 }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors._form).toBeUndefined();
      expect(mockFetch).toHaveBeenCalled();
    });

    it('increments submission count after successful submission', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(localStorageMock.setItem).toHaveBeenCalledWith(
        'form_submissions_count',
        expect.any(String)
      );
    });
  });

  // ==========================================
  // Spam Protection (Honeypot)
  // ==========================================
  describe('spam protection (honeypot)', () => {
    it('silently rejects when honeypot is filled', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        honeypot: 'bot-filled-this',
        spamProtection: { enableTimeCheck: false, enableHoneypot: true }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.isSubmitted).toBe(true);
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('proceeds normally when honeypot is empty', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        honeypot: '',
        spamProtection: { enableTimeCheck: false, enableHoneypot: true }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(mockFetch).toHaveBeenCalled();
    });
  });

  // ==========================================
  // Spam Protection (Time Check)
  // ==========================================
  describe('spam protection (time check)', () => {
    it('blocks submission when form filled too quickly', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        spamProtection: { enableTimeCheck: true, minimumTime: 5 }
      })));

      // formLoadTime is set to Date.now() on mount, so submitting immediately should block
      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors._form).toBe('Please take your time filling out the form.');
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('allows submission after enough time has passed', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        spamProtection: { enableTimeCheck: true, minimumTime: 1 }
      })));

      // Manually set formLoadTime to the past
      result.current.formLoadTime.current = Date.now() - 5000;

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors._form).toBeUndefined();
      expect(mockFetch).toHaveBeenCalled();
    });
  });

  // ==========================================
  // Error Handling -- network failure
  // ==========================================
  describe('error handling (network failure)', () => {
    it('shows toast on network error', async () => {
      mockFetch.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({
        title: 'Error',
        description: 'Failed to submit form. Please try again.',
        variant: 'destructive'
      }));
    });

    it('does not set isSubmitted on network error', async () => {
      mockFetch.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.isSubmitted).toBe(false);
    });

    it('sets isSubmitting to false after network error', async () => {
      mockFetch.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.isSubmitting).toBe(false);
    });

    it('does not reset formData on network error', async () => {
      const setFormData = vi.fn();
      mockFetch.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        formData: { name: 'Test' },
        setFormData,
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(setFormData).not.toHaveBeenCalledWith({});
    });
  });

  // ==========================================
  // Error Handling -- server error (non-ok response)
  // ==========================================
  describe('error handling (server error)', () => {
    it('shows toast when server responds with non-ok status', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 500,
      });

      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({
        title: 'Error',
        description: 'Failed to submit form. Please try again.',
        variant: 'destructive'
      }));
    });

    it('does not set isSubmitted on server error', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 500,
      });

      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.isSubmitted).toBe(false);
    });

    it('handles 400 bad request error', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 400,
      });

      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({
        title: 'Error',
        variant: 'destructive'
      }));
    });

    it('sets isSubmitting to false after server error', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 500,
      });

      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.isSubmitting).toBe(false);
    });
  });

  // ==========================================
  // Loading State
  // ==========================================
  describe('loading state', () => {
    it('isSubmitting is true during fetch call', async () => {
      let resolvePromise: (value: unknown) => void;
      const fetchPromise = new Promise((resolve) => { resolvePromise = resolve; });
      mockFetch.mockReturnValue(fetchPromise);

      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        spamProtection: { enableTimeCheck: false }
      })));

      // Start the submission but don't resolve the fetch yet
      let submitPromise: Promise<void>;
      act(() => {
        submitPromise = result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      // During fetch, isSubmitting should be true
      expect(result.current.isSubmitting).toBe(true);

      // Resolve the fetch
      await act(async () => {
        resolvePromise!({ ok: true, json: () => Promise.resolve({}) });
        await submitPromise;
      });

      expect(result.current.isSubmitting).toBe(false);
    });
  });

  // ==========================================
  // Success State and Reset
  // ==========================================
  describe('success state and reset', () => {
    it('can manually reset isSubmitted via setIsSubmitted', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.isSubmitted).toBe(true);

      act(() => {
        result.current.setIsSubmitted(false);
      });

      expect(result.current.isSubmitted).toBe(false);
    });

    it('can manually reset errors via setErrors', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        fields: [{ id: 'name', label: 'Name', type: 'text', required: true }],
        formData: {},
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(Object.keys(result.current.errors).length).toBeGreaterThan(0);

      act(() => {
        result.current.setErrors({});
      });

      expect(result.current.errors).toEqual({});
    });
  });

  // ==========================================
  // Data Preparation
  // ==========================================
  describe('data preparation', () => {
    it('converts Date objects to ISO strings in submitted data', async () => {
      const testDate = new Date('2024-06-15T10:30:00Z');
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        formData: { eventDate: testDate },
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      const body = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(body.formData.eventDate).toBe(testDate.toISOString());
    });

    it('includes emailSubject in the request body', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        emailSubject: 'New form submission',
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      const body = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(body.emailSubject).toBe('New form submission');
    });

    it('maps field metadata (id, label, type) in the request body', async () => {
      const { result } = renderHook(() => useFormSubmitStatic(createDefaultProps({
        fields: [
          { id: 'name', label: 'Full Name', type: 'text', required: true },
          { id: 'email', label: 'Email Address', type: 'email', required: false },
        ],
        formData: { name: 'Test', email: 'test@example.com' },
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      const body = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(body.fields).toEqual([
        { id: 'name', label: 'Full Name', type: 'text' },
        { id: 'email', label: 'Email Address', type: 'email' },
      ]);
    });
  });
});
