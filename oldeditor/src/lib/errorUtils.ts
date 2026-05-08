/**
 * Safely extracts an error message from an unknown error type.
 * Handles Error instances, strings, Supabase PostgrestError objects, and unknown types.
 */
export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === 'string') {
    return error;
  }
  // Handle Supabase PostgrestError objects
  if (typeof error === 'object' && error !== null) {
    const err = error as Record<string, unknown>;
    if (err.message) {
      const parts = [String(err.message)];
      if (err.details) parts.push(`Details: ${err.details}`);
      if (err.hint) parts.push(`Hint: ${err.hint}`);
      if (err.code) parts.push(`Code: ${err.code}`);
      return parts.join(' | ');
    }
  }
  return 'An unknown error occurred';
}
