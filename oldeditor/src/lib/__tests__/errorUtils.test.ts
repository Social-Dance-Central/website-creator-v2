import { describe, it, expect } from 'vitest';
import { getErrorMessage } from '../errorUtils';

describe('errorUtils', () => {
  describe('getErrorMessage', () => {
    it('extracts message from Error instance', () => {
      expect(getErrorMessage(new Error('something broke'))).toBe('something broke');
    });

    it('returns string errors as-is', () => {
      expect(getErrorMessage('plain error string')).toBe('plain error string');
    });

    it('handles PostgrestError with message only', () => {
      expect(getErrorMessage({ message: 'duplicate key' })).toBe('duplicate key');
    });

    it('handles PostgrestError with message and details', () => {
      const error = { message: 'insert failed', details: 'Key already exists' };
      expect(getErrorMessage(error)).toBe('insert failed | Details: Key already exists');
    });

    it('handles PostgrestError with message, details, hint, and code', () => {
      const error = {
        message: 'insert failed',
        details: 'Key already exists',
        hint: 'Use upsert',
        code: '23505',
      };
      expect(getErrorMessage(error)).toBe(
        'insert failed | Details: Key already exists | Hint: Use upsert | Code: 23505'
      );
    });

    it('returns default message for null', () => {
      expect(getErrorMessage(null)).toBe('An unknown error occurred');
    });

    it('returns default message for undefined', () => {
      expect(getErrorMessage(undefined)).toBe('An unknown error occurred');
    });

    it('returns default message for number', () => {
      expect(getErrorMessage(42)).toBe('An unknown error occurred');
    });

    it('returns default message for empty object', () => {
      expect(getErrorMessage({})).toBe('An unknown error occurred');
    });

    it('returns default message for boolean', () => {
      expect(getErrorMessage(true)).toBe('An unknown error occurred');
    });
  });
});
