/**
 * HTML utility functions for form-submission email formatting and XSS prevention.
 *
 * Ported from the v1 editor (`Social-Dance-Central/website-creator`, `server/lib/htmlUtils.ts`) so that the v2
 * `/api/v1/submit-form` route renders notification emails identically.
 */

/**
 * Escape HTML to prevent XSS in email content.
 */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Format a submitted field value for email display.
 */
export function formatFieldValue(value: unknown, type: string): string {
  if (value === null || value === undefined) return "Not provided";

  if (type === "checkbox") {
    if (Array.isArray(value)) return value.join(", ");
    // A non-array checkbox value is a boolean; box-typed values read as always
    // truthy to the linter, but `false` legitimately reaches here at runtime.
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    return value ? "Yes" : "No";
  }

  // Mirror v1: only treat `date` fields as dates when the value is non-empty;
  // an empty value falls through to the String() coercion below. The box type
  // reads as always truthy to the linter, but "" / 0 reach here at runtime.
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  if (type === "date" && value) {
    try {
      return new Date(value as string | number | Date).toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
      });
    } catch {
      // eslint-disable-next-line @typescript-eslint/no-base-to-string
      return String(value);
    }
  }

  // Unreachable via the live API: submitFormSchema.formData (server/web/routes/forms.ts)
  // constrains values to string|boolean|number|string[]|null, so an object can never
  // survive validation to reach here. Kept for v1 test parity (html-utils.test.ts).
  if (
    type === "file" &&
    typeof value === "object" &&
    "name" in value &&
    typeof (value as { name: unknown }).name === "string"
  ) {
    return `File: ${(value as { name: string }).name}`;
  }

  // Mirror v1: everything else is coerced with String(). For plain objects this
  // yields "[object Object]", which v1's tests assert and the v1 email relied on.
  // eslint-disable-next-line @typescript-eslint/no-base-to-string
  return String(value);
}
