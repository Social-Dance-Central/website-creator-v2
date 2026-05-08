import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useFormSubmit } from '../useFormSubmit';

// Mock fetch for /api/submit-form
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
  fields: [],
  formData: {},
  setFormData: vi.fn(),
  setFileNames: vi.fn(),
  honeypot: '',
  spamProtection: {},
  pageId: 'test-page-id',
  sectionId: 'test-section-id',
  notificationEmail: 'test@example.com',
  ...overrides
});

describe('useFormSubmit', () => {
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
  // Hook State Initialization Tests
  // ==========================================
  describe('initialization', () => {
    it('returns isSubmitting as false initially', () => {
      const { result } = renderHook(() => useFormSubmit(createDefaultProps()));
      expect(result.current.isSubmitting).toBe(false);
    });

    it('returns isSubmitted as false initially', () => {
      const { result } = renderHook(() => useFormSubmit(createDefaultProps()));
      expect(result.current.isSubmitted).toBe(false);
    });

    it('returns empty errors object initially', () => {
      const { result } = renderHook(() => useFormSubmit(createDefaultProps()));
      expect(result.current.errors).toEqual({});
    });
  });

  // ==========================================
  // Validation Regex Edge Cases
  // ==========================================
  describe('email validation', () => {
    it('accepts valid email formats', async () => {
      const setFormData = vi.fn();
      const { result } = renderHook(() => useFormSubmit(createDefaultProps({
        fields: [{ id: 'email', label: 'Email', type: 'email', required: true }],
        formData: { email: 'user@domain.com' },
        setFormData,
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors.email).toBeUndefined();
    });

    it('accepts email with subdomain', async () => {
      const { result } = renderHook(() => useFormSubmit(createDefaultProps({
        fields: [{ id: 'email', label: 'Email', type: 'email', required: true }],
        formData: { email: 'user.name@sub.domain.co.uk' },
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors.email).toBeUndefined();
    });

    it('rejects email without @ symbol', async () => {
      const { result } = renderHook(() => useFormSubmit(createDefaultProps({
        fields: [{ id: 'email', label: 'Email', type: 'email', required: true }],
        formData: { email: 'invalidemail.com' },
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors.email).toBe('Please enter a valid email address');
    });

    it('rejects email without domain', async () => {
      const { result } = renderHook(() => useFormSubmit(createDefaultProps({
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

  describe('phone validation', () => {
    it('accepts valid phone with country code', async () => {
      const { result } = renderHook(() => useFormSubmit(createDefaultProps({
        fields: [{ id: 'phone', label: 'Phone', type: 'phone', required: true }],
        formData: { phone: '+1 (555) 123-4567' },
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors.phone).toBeUndefined();
    });

    it('accepts simple numeric phone', async () => {
      const { result } = renderHook(() => useFormSubmit(createDefaultProps({
        fields: [{ id: 'phone', label: 'Phone', type: 'phone', required: true }],
        formData: { phone: '5551234567' },
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors.phone).toBeUndefined();
    });

    it('rejects phone too short', async () => {
      const { result } = renderHook(() => useFormSubmit(createDefaultProps({
        fields: [{ id: 'phone', label: 'Phone', type: 'phone', required: true }],
        formData: { phone: '123' },
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors.phone).toBe('Please enter a valid phone number');
    });

    it('rejects alphabetic phone', async () => {
      const { result } = renderHook(() => useFormSubmit(createDefaultProps({
        fields: [{ id: 'phone', label: 'Phone', type: 'phone', required: true }],
        formData: { phone: 'abc' },
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors.phone).toBe('Please enter a valid phone number');
    });
  });

  // ==========================================
  // Rate Limiting Tests
  // ==========================================
  describe('rate limiting', () => {
    it('allows submission when no prior submissions', async () => {
      const { result } = renderHook(() => useFormSubmit(createDefaultProps({
        spamProtection: { enableTimeCheck: false, maxSubmissionsPerHour: 5 }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors._form).toBeUndefined();
      expect(mockFetch).toHaveBeenCalledWith('/api/submit-form', expect.any(Object));
    });

    it('blocks submission when rate limit exceeded', async () => {
      // Pre-set rate limit data
      const timestamp = Date.now();
      localStorageMock.setItem('form_submissions_count', JSON.stringify({ count: 5, timestamp }));

      const { result } = renderHook(() => useFormSubmit(createDefaultProps({
        spamProtection: { enableTimeCheck: false, maxSubmissionsPerHour: 5 }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors._form).toBe('Too many submissions. Please try again later.');
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('allows submission when rate limit expired (> 1 hour ago)', async () => {
      // Pre-set rate limit data from 2 hours ago
      const twoHoursAgo = Date.now() - (2 * 60 * 60 * 1000);
      localStorageMock.setItem('form_submissions_count', JSON.stringify({ count: 10, timestamp: twoHoursAgo }));

      const { result } = renderHook(() => useFormSubmit(createDefaultProps({
        spamProtection: { enableTimeCheck: false, maxSubmissionsPerHour: 5 }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.errors._form).toBeUndefined();
      expect(mockFetch).toHaveBeenCalled();
    });
  });

  // ==========================================
  // Spam Protection (Honeypot)
  // ==========================================
  describe('spam protection', () => {
    it('silently rejects when honeypot is filled', async () => {
      const { result } = renderHook(() => useFormSubmit(createDefaultProps({
        honeypot: 'bot-filled-this',
        spamProtection: { enableTimeCheck: false, enableHoneypot: true }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      // Should mark as submitted but NOT call fetch
      expect(result.current.isSubmitted).toBe(true);
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('proceeds normally when honeypot is empty', async () => {
      const { result } = renderHook(() => useFormSubmit(createDefaultProps({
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
  // API Call Tests
  // ==========================================
  describe('API submission', () => {
    it('sends form data to /api/submit-form', async () => {
      const { result } = renderHook(() => useFormSubmit(createDefaultProps({
        formData: { name: 'John Doe', email: 'john@example.com' },
        fields: [
          { id: 'name', label: 'Name', type: 'text', required: true },
          { id: 'email', label: 'Email', type: 'email', required: true }
        ],
        formTitle: 'Contact Form',
        pageTitle: 'My Page',
        notificationEmail: 'admin@example.com',
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(mockFetch).toHaveBeenCalledWith('/api/submit-form', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: expect.any(String)
      });

      // Verify the body content
      const callBody = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(callBody.notificationEmail).toBe('admin@example.com');
      expect(callBody.formTitle).toBe('Contact Form');
      expect(callBody.formData.name).toBe('John Doe');
    });

    it('converts Date objects to ISO strings', async () => {
      const testDate = new Date('2024-06-15T10:30:00Z');
      const { result } = renderHook(() => useFormSubmit(createDefaultProps({
        formData: { eventDate: testDate },
        spamProtection: { enableTimeCheck: false }
      })));

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      const callBody = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(callBody.formData.eventDate).toBe(testDate.toISOString());
    });
  });

  // ==========================================
  // State Transitions
  // ==========================================
  describe('state transitions', () => {
    it('sets isSubmitted to true on successful submission', async () => {
      const { result } = renderHook(() => useFormSubmit(createDefaultProps({
        spamProtection: { enableTimeCheck: false }
      })));

      expect(result.current.isSubmitted).toBe(false);

      await act(async () => {
        await result.current.handleSubmit({ preventDefault: vi.fn() } as any);
      });

      expect(result.current.isSubmitted).toBe(true);
    });

    it('resets formData on successful submission', async () => {
      const setFormData = vi.fn();
      const setFileNames = vi.fn();
      
      const { result } = renderHook(() => useFormSubmit(createDefaultProps({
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

    it('shows toast on API error', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        json: () => Promise.resolve({ error: 'Server error' })
      });

      const { result } = renderHook(() => useFormSubmit(createDefaultProps({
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

    it('handles API error when response.json() throws', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        json: () => Promise.reject(new Error('Invalid JSON'))
      });

      const { result } = renderHook(() => useFormSubmit(createDefaultProps({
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
  });
});
