/**
 * @file useFormSubmitCore.ts
 * @description Shared form submission logic: interfaces, validation, rate limiting, spam checks.
 * Used by both useFormSubmit (editor) and useFormSubmitStatic (exported sites).
 */

// ── Shared Interfaces ──────────────────────────────────────────────────────

export interface FormField {
  id: string;
  label: string;
  type: "text" | "email" | "phone" | "textarea" | "select" | "date" | "checkbox" | "file";
  required: boolean;
  options?: string[];
  acceptedFileTypes?: string;
}

export interface SpamProtectionSettings {
  enableHoneypot?: boolean;
  enableTimeCheck?: boolean;
  minimumTime?: number; // seconds
  maxSubmissionsPerHour?: number;
}

export interface FormSubmitCoreProps {
  fields: FormField[];
  formData: Record<string, unknown>;
  setFormData: React.Dispatch<React.SetStateAction<Record<string, unknown>>>;
  setFileNames: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  honeypot: string;
  spamProtection: SpamProtectionSettings;
  formTitle?: string;
  notificationEmail?: string;
  emailSubject?: string;
  pageTitle?: string;
}

export interface FormSubmitCoreResult {
  isSubmitting: boolean;
  isSubmitted: boolean;
  setIsSubmitted: React.Dispatch<React.SetStateAction<boolean>>;
  errors: Record<string, string>;
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  formLoadTime: React.MutableRefObject<number>;
}

// ── Rate Limiting ──────────────────────────────────────────────────────────

const RATE_LIMIT_KEY = "form_submissions_count";

export const getSubmissionCount = (): { count: number; timestamp: number } => {
  try {
    const stored = localStorage.getItem(RATE_LIMIT_KEY);
    if (stored) {
      return JSON.parse(stored);
    }
  } catch { /* empty */ }
  return { count: 0, timestamp: Date.now() };
};

export const incrementSubmissionCount = () => {
  const current = getSubmissionCount();
  const hourAgo = Date.now() - 60 * 60 * 1000;

  if (current.timestamp < hourAgo) {
    localStorage.setItem(RATE_LIMIT_KEY, JSON.stringify({ count: 1, timestamp: Date.now() }));
  } else {
    localStorage.setItem(RATE_LIMIT_KEY, JSON.stringify({ count: current.count + 1, timestamp: Date.now() }));
  }
};

// ── Validation ─────────────────────────────────────────────────────────────

export const validateEmail = (email: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

export const validatePhone = (phone: string) =>
  /^[+]?[\d\s()-]{7,}$/.test(phone);

/**
 * Validate form fields and return error map.
 * Returns empty object if all fields are valid.
 */
export function validateFields(
  fields: FormField[],
  formData: Record<string, unknown>,
): Record<string, string> {
  const errors: Record<string, string> = {};

  for (const field of fields) {
    const value = formData[field.id];

    if (field.required) {
      if (field.type === "checkbox") {
        const checkedOptions = Array.isArray(value) ? value as string[] : [];
        if (checkedOptions.length === 0) {
          errors[field.id] = "Please select at least one option";
          continue;
        }
      } else if (!value || (typeof value === "string" && !value.trim())) {
        errors[field.id] = `${field.label} is required`;
        continue;
      }
    }

    if (value && field.type === "email" && !validateEmail(String(value))) {
      errors[field.id] = "Please enter a valid email address";
    }

    if (value && field.type === "phone" && !validatePhone(String(value))) {
      errors[field.id] = "Please enter a valid phone number";
    }
  }

  return errors;
}

// ── Spam Checks ────────────────────────────────────────────────────────────

export interface SpamCheckResult {
  blocked: boolean;
  silentReject?: boolean; // honeypot — show fake success
  errorMessage?: string;
  spamScore?: number;
}

export function runSpamChecks(
  honeypot: string,
  spamProtection: SpamProtectionSettings,
  formLoadTime: number,
): SpamCheckResult {
  let spamScore = 0;

  // Honeypot
  if (spamProtection.enableHoneypot !== false && honeypot) {
    spamScore += 50;
  }

  // Time-based
  const timeSpent = (Date.now() - formLoadTime) / 1000;
  const minTime = spamProtection.minimumTime ?? 3;
  if (spamProtection.enableTimeCheck !== false && timeSpent < minTime) {
    return { blocked: true, errorMessage: "Please take your time filling out the form." };
  }

  // Rate limiting
  const { count, timestamp } = getSubmissionCount();
  const hourAgo = Date.now() - 60 * 60 * 1000;
  const maxPerHour = spamProtection.maxSubmissionsPerHour ?? 5;
  if (timestamp > hourAgo && count >= maxPerHour) {
    return { blocked: true, errorMessage: "Too many submissions. Please try again later." };
  }

  if (spamScore >= 50) {
    return { blocked: true, silentReject: true, spamScore };
  }

  return { blocked: false, spamScore };
}

/**
 * Prepare form data for submission — converts Date objects to ISO strings.
 */
export function prepareFormData(formData: Record<string, unknown>): Record<string, unknown> {
  const prepared: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(formData)) {
    if (value instanceof Date) {
      prepared[key] = value.toISOString();
    } else {
      prepared[key] = value;
    }
  }
  return prepared;
}
