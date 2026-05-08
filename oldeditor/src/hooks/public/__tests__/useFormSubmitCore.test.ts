import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  validateEmail,
  validatePhone,
  validateFields,
  runSpamChecks,
  getSubmissionCount,
  incrementSubmissionCount,
  prepareFormData,
  type FormField,
} from '../useFormSubmitCore';

// Mock localStorage
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: vi.fn((key: string) => store[key] || null),
    setItem: vi.fn((key: string, value: string) => { store[key] = value; }),
    removeItem: vi.fn((key: string) => { delete store[key]; }),
    clear: vi.fn(() => { store = {}; }),
    get store() { return store; },
  };
})();

Object.defineProperty(window, 'localStorage', { value: localStorageMock });

describe('useFormSubmitCore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorageMock.clear();
  });

  // ==========================================
  // validateEmail
  // ==========================================
  describe('validateEmail', () => {
    it('accepts valid email', () => {
      expect(validateEmail('test@example.com')).toBe(true);
    });

    it('rejects email without @', () => {
      expect(validateEmail('testexample.com')).toBe(false);
    });

    it('rejects email without domain extension', () => {
      expect(validateEmail('test@')).toBe(false);
    });
  });

  // ==========================================
  // validatePhone
  // ==========================================
  describe('validatePhone', () => {
    it('accepts valid phone number', () => {
      expect(validatePhone('+1 (555) 123-4567')).toBe(true);
    });

    it('rejects short phone', () => {
      expect(validatePhone('123')).toBe(false);
    });
  });

  // ==========================================
  // validateFields — lines 94-102 (checkbox + required empty)
  // ==========================================
  describe('validateFields', () => {
    it('returns empty object for valid fields', () => {
      const fields: FormField[] = [
        { id: 'name', label: 'Name', type: 'text', required: true },
      ];
      const formData = { name: 'John' };
      expect(validateFields(fields, formData)).toEqual({});
    });

    it('returns error for required text field with empty string', () => {
      const fields: FormField[] = [
        { id: 'name', label: 'Name', type: 'text', required: true },
      ];
      const formData = { name: '' };
      const errors = validateFields(fields, formData);
      expect(errors.name).toBe('Name is required');
    });

    it('returns error for required text field with whitespace only', () => {
      const fields: FormField[] = [
        { id: 'name', label: 'Name', type: 'text', required: true },
      ];
      const formData = { name: '   ' };
      const errors = validateFields(fields, formData);
      expect(errors.name).toBe('Name is required');
    });

    it('returns error for required text field with undefined value', () => {
      const fields: FormField[] = [
        { id: 'name', label: 'Name', type: 'text', required: true },
      ];
      const formData = {};
      const errors = validateFields(fields, formData);
      expect(errors.name).toBe('Name is required');
    });

    // Line 94-99: checkbox validation — required checkbox with no selections
    it('returns error for required checkbox with empty array', () => {
      const fields: FormField[] = [
        { id: 'options', label: 'Options', type: 'checkbox', required: true },
      ];
      const formData = { options: [] };
      const errors = validateFields(fields, formData);
      expect(errors.options).toBe('Please select at least one option');
    });

    it('returns error for required checkbox with undefined value', () => {
      const fields: FormField[] = [
        { id: 'options', label: 'Options', type: 'checkbox', required: true },
      ];
      const formData = {};
      const errors = validateFields(fields, formData);
      expect(errors.options).toBe('Please select at least one option');
    });

    it('passes for required checkbox with selections', () => {
      const fields: FormField[] = [
        { id: 'options', label: 'Options', type: 'checkbox', required: true },
      ];
      const formData = { options: ['A', 'B'] };
      const errors = validateFields(fields, formData);
      expect(errors.options).toBeUndefined();
    });

    it('skips validation for non-required fields', () => {
      const fields: FormField[] = [
        { id: 'name', label: 'Name', type: 'text', required: false },
      ];
      const formData = {};
      expect(validateFields(fields, formData)).toEqual({});
    });

    it('validates email format when value present', () => {
      const fields: FormField[] = [
        { id: 'email', label: 'Email', type: 'email', required: false },
      ];
      const formData = { email: 'invalid' };
      const errors = validateFields(fields, formData);
      expect(errors.email).toBe('Please enter a valid email address');
    });

    it('validates phone format when value present', () => {
      const fields: FormField[] = [
        { id: 'phone', label: 'Phone', type: 'phone', required: false },
      ];
      const formData = { phone: 'abc' };
      const errors = validateFields(fields, formData);
      expect(errors.phone).toBe('Please enter a valid phone number');
    });

    it('skips email validation when value is empty and not required', () => {
      const fields: FormField[] = [
        { id: 'email', label: 'Email', type: 'email', required: false },
      ];
      const formData = { email: '' };
      expect(validateFields(fields, formData)).toEqual({});
    });

    it('reports required error before format validation for email', () => {
      const fields: FormField[] = [
        { id: 'email', label: 'Email', type: 'email', required: true },
      ];
      const formData = { email: '' };
      const errors = validateFields(fields, formData);
      // Required error comes first (continue skips format check)
      expect(errors.email).toBe('Email is required');
    });
  });

  // ==========================================
  // runSpamChecks — line 143 (time check blocked)
  // ==========================================
  describe('runSpamChecks', () => {
    it('blocks submission when form filled too quickly (time check)', () => {
      const formLoadTime = Date.now(); // just loaded
      const result = runSpamChecks('', { enableTimeCheck: true, minimumTime: 5 }, formLoadTime);
      expect(result.blocked).toBe(true);
      expect(result.errorMessage).toBe('Please take your time filling out the form.');
    });

    it('allows submission when enough time has passed', () => {
      const formLoadTime = Date.now() - 10000; // 10 seconds ago
      const result = runSpamChecks('', { enableTimeCheck: true, minimumTime: 5 }, formLoadTime);
      expect(result.blocked).toBe(false);
    });

    it('uses default minimum time of 3 seconds when not specified', () => {
      const formLoadTime = Date.now() - 1000; // 1 second ago
      const result = runSpamChecks('', { enableTimeCheck: true }, formLoadTime);
      expect(result.blocked).toBe(true);
      expect(result.errorMessage).toBe('Please take your time filling out the form.');
    });

    it('blocks with silent reject when honeypot is filled', () => {
      const formLoadTime = Date.now() - 10000; // enough time passed
      const result = runSpamChecks('bot-value', { enableHoneypot: true, enableTimeCheck: false }, formLoadTime);
      expect(result.blocked).toBe(true);
      expect(result.silentReject).toBe(true);
      expect(result.spamScore).toBeGreaterThanOrEqual(50);
    });

    it('does not block when honeypot is empty', () => {
      const formLoadTime = Date.now() - 10000;
      const result = runSpamChecks('', { enableHoneypot: true, enableTimeCheck: false }, formLoadTime);
      expect(result.blocked).toBe(false);
    });

    it('blocks when rate limit exceeded', () => {
      const timestamp = Date.now();
      localStorageMock.setItem('form_submissions_count', JSON.stringify({ count: 5, timestamp }));

      const formLoadTime = Date.now() - 10000;
      const result = runSpamChecks('', { enableTimeCheck: false, maxSubmissionsPerHour: 5 }, formLoadTime);
      expect(result.blocked).toBe(true);
      expect(result.errorMessage).toBe('Too many submissions. Please try again later.');
    });

    it('allows when rate limit not reached', () => {
      const timestamp = Date.now();
      localStorageMock.setItem('form_submissions_count', JSON.stringify({ count: 2, timestamp }));

      const formLoadTime = Date.now() - 10000;
      const result = runSpamChecks('', { enableTimeCheck: false, maxSubmissionsPerHour: 5 }, formLoadTime);
      expect(result.blocked).toBe(false);
    });

    it('allows when rate limit timestamp is old (> 1 hour)', () => {
      const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
      localStorageMock.setItem('form_submissions_count', JSON.stringify({ count: 100, timestamp: twoHoursAgo }));

      const formLoadTime = Date.now() - 10000;
      const result = runSpamChecks('', { enableTimeCheck: false, maxSubmissionsPerHour: 5 }, formLoadTime);
      expect(result.blocked).toBe(false);
    });

    it('uses default maxSubmissionsPerHour of 5 when not specified', () => {
      const timestamp = Date.now();
      localStorageMock.setItem('form_submissions_count', JSON.stringify({ count: 5, timestamp }));

      const formLoadTime = Date.now() - 10000;
      const result = runSpamChecks('', { enableTimeCheck: false }, formLoadTime);
      expect(result.blocked).toBe(true);
    });
  });

  // ==========================================
  // getSubmissionCount
  // ==========================================
  describe('getSubmissionCount', () => {
    it('returns default when no stored data', () => {
      const result = getSubmissionCount();
      expect(result.count).toBe(0);
      expect(result.timestamp).toBeDefined();
    });

    it('returns stored data when available', () => {
      const data = { count: 3, timestamp: 1234567890 };
      localStorageMock.setItem('form_submissions_count', JSON.stringify(data));
      const result = getSubmissionCount();
      expect(result.count).toBe(3);
      expect(result.timestamp).toBe(1234567890);
    });

    it('returns default when localStorage throws', () => {
      localStorageMock.getItem.mockImplementationOnce(() => { throw new Error('fail'); });
      const result = getSubmissionCount();
      expect(result.count).toBe(0);
    });
  });

  // ==========================================
  // incrementSubmissionCount
  // ==========================================
  describe('incrementSubmissionCount', () => {
    it('increments count for recent submissions', () => {
      const timestamp = Date.now();
      localStorageMock.setItem('form_submissions_count', JSON.stringify({ count: 2, timestamp }));

      incrementSubmissionCount();

      const stored = JSON.parse(localStorageMock.store['form_submissions_count']);
      expect(stored.count).toBe(3);
    });

    it('resets count when timestamp is older than 1 hour', () => {
      const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
      localStorageMock.setItem('form_submissions_count', JSON.stringify({ count: 10, timestamp: twoHoursAgo }));

      incrementSubmissionCount();

      const stored = JSON.parse(localStorageMock.store['form_submissions_count']);
      expect(stored.count).toBe(1);
    });
  });

  // ==========================================
  // prepareFormData
  // ==========================================
  describe('prepareFormData', () => {
    it('converts Date objects to ISO strings', () => {
      const date = new Date('2024-01-15T10:30:00Z');
      const result = prepareFormData({ date, name: 'John' });
      expect(result.date).toBe(date.toISOString());
      expect(result.name).toBe('John');
    });

    it('passes non-Date values through unchanged', () => {
      const result = prepareFormData({ name: 'John', age: 30, active: true });
      expect(result).toEqual({ name: 'John', age: 30, active: true });
    });

    it('handles empty object', () => {
      const result = prepareFormData({});
      expect(result).toEqual({});
    });
  });
});
